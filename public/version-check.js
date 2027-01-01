/**
 * Pure freshness-check helpers + seamless auto-update & stale-session watcher.
 * Covers three real-world scenarios:
 *  1. Customer gone too long (>= 30 min away or idle) -> immediate refresh on return/idle.
 *  2. New version deployed while away or stale cached HTML -> immediate refresh on return.
 *  3. New version deployed live while customer is actively browsing -> brief editorial
 *     heads-up banner with a 5-second countdown + Refresh Now / Later buttons (and pauses
 *     auto-refresh automatically if the customer is filling out a booking request).
 */

export const VERSION_RELOAD_STORAGE_KEY = 'blondie_reloaded_version_v1';
export const STALE_RELOAD_STORAGE_KEY = 'blondie_stale_reloaded_at_v1';
export const VERSION_CHECK_INTERVAL_MS = 5 * 1000;
export const ACTIVE_POLL_INTERVAL_MS = 2 * 60 * 1000;
export const AWAY_REFRESH_THRESHOLD_MS = 30 * 60 * 1000;
export const STALE_RELOAD_COOLDOWN_MS = 60 * 1000;
export const ACTIVE_UPDATE_COUNTDOWN_SEC = 5;

/**
 * Normalizes a build version string; returns empty string for missing or unreplaced placeholders.
 * @param {unknown} value
 */
export function normalizeAppVersion(value) {
  const str = String(value || '').trim();
  if (!str || str === '__APP_VERSION__') return '';
  return str;
}

/**
 * Determines whether the page should reload immediately for a newer server version.
 * Guards against infinite reload loops and avoids interrupting unsaved form edits.
 * @param {{
 *   currentVersion?: string,
 *   serverVersion?: string,
 *   lastReloadedVersion?: string | null,
 *   isDirty?: boolean,
 * }} params
 */
export function shouldReloadForNewVersion({
  currentVersion = '',
  serverVersion = '',
  lastReloadedVersion = '',
  isDirty = false,
} = {}) {
  return (
    decideVersionUpdateAction({
      currentVersion,
      serverVersion,
      lastReloadedVersion,
      isDirty,
      trigger: 'return',
    }) === 'reload-now'
  );
}

/**
 * Decides how to react when the server reports a version:
 *  - 'none': already up to date, invalid placeholder, loop-guarded, or dismissed for active poll
 *  - 'reload-now': silent immediate reload (returning tab / stale HTML, no unsaved form)
 *  - 'notify-countdown': polite heads-up banner with countdown (new version while actively browsing)
 *  - 'notify-manual': non-intrusive banner without auto-reload (unsaved booking form edits)
 * @param {{
 *   currentVersion?: string,
 *   serverVersion?: string,
 *   lastReloadedVersion?: string | null,
 *   dismissedVersion?: string | null,
 *   isDirty?: boolean,
 *   trigger?: 'return' | 'active',
 * }} params
 * @returns {'none' | 'reload-now' | 'notify-countdown' | 'notify-manual'}
 */
export function decideVersionUpdateAction({
  currentVersion = '',
  serverVersion = '',
  lastReloadedVersion = '',
  dismissedVersion = '',
  isDirty = false,
  trigger = 'return',
} = {}) {
  const current = normalizeAppVersion(currentVersion);
  const incoming = normalizeAppVersion(serverVersion);
  const lastReloaded = normalizeAppVersion(lastReloadedVersion);
  const dismissed = normalizeAppVersion(dismissedVersion);

  if (!current || !incoming) return 'none';
  if (current === incoming) return 'none';
  if (lastReloaded && lastReloaded === incoming) return 'none';

  if (trigger === 'active') {
    if (dismissed && dismissed === incoming) return 'none';
    return isDirty ? 'notify-manual' : 'notify-countdown';
  }

  return isDirty ? 'notify-manual' : 'reload-now';
}

/**
 * Determines whether a session has been away/idle long enough to warrant an immediate fresh reload.
 * Protects unsaved booking forms and enforces a cooldown so stale reloads can never loop.
 * @param {{
 *   awaySince?: number,
 *   now?: number,
 *   thresholdMs?: number,
 *   lastStaleReloadAt?: number,
 *   cooldownMs?: number,
 *   isDirty?: boolean,
 * }} params
 */
export function shouldReloadForStaleSession({
  awaySince = 0,
  now = Date.now(),
  thresholdMs = AWAY_REFRESH_THRESHOLD_MS,
  lastStaleReloadAt = 0,
  cooldownMs = STALE_RELOAD_COOLDOWN_MS,
  isDirty = false,
} = {}) {
  if (isDirty) return false;
  if (!Number.isFinite(awaySince) || awaySince <= 0) return false;
  if (!Number.isFinite(now) || now - awaySince < thresholdMs) return false;
  if (
    Number.isFinite(lastStaleReloadAt) &&
    lastStaleReloadAt > 0 &&
    now - lastStaleReloadAt < cooldownMs
  ) {
    return false;
  }
  return true;
}

/**
 * Throttles routine focus/visibility checks while allowing immediate checks on bfcache restore.
 * @param {{
 *   lastCheckedAt?: number,
 *   now?: number,
 *   minIntervalMs?: number,
 *   force?: boolean,
 * }} params
 */
export function isVersionCheckDue({
  lastCheckedAt = 0,
  now = Date.now(),
  minIntervalMs = VERSION_CHECK_INTERVAL_MS,
  force = false,
} = {}) {
  if (force) return true;
  if (!lastCheckedAt) return true;
  return now - lastCheckedAt >= minIntervalMs;
}

/**
 * Starts the automatic freshness & stale-session watcher in the browser.
 * @param {{
 *   isDirty?: () => boolean,
 *   awayThresholdMs?: number,
 *   activePollIntervalMs?: number,
 *   countdownSeconds?: number,
 * }} [options]
 */
export function initAutoVersionRefresh({
  isDirty = () => false,
  awayThresholdMs = AWAY_REFRESH_THRESHOLD_MS,
  activePollIntervalMs = ACTIVE_POLL_INTERVAL_MS,
  countdownSeconds = ACTIVE_UPDATE_COUNTDOWN_SEC,
} = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const metaEl = document.querySelector('meta[name="app-version"]');
  const currentVersion = normalizeAppVersion(metaEl?.getAttribute('content'));

  let lastCheckedAt = 0;
  let inFlight = false;
  let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : 0;
  let lastActivityAt = Date.now();
  let lastActivityRecordAt = lastActivityAt;
  let dismissedVersion = '';

  let bannerEl = null;
  let bannerMsgEl = null;
  let bannerServerVersion = '';
  let bannerMode = '';
  let countdownTimer = null;
  let countdownRemaining = 0;

  const readLastReloaded = () => {
    try {
      return window.sessionStorage?.getItem(VERSION_RELOAD_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  };

  const markReloaded = (ver) => {
    if (!ver) return;
    try {
      window.sessionStorage?.setItem(VERSION_RELOAD_STORAGE_KEY, ver);
    } catch {
      // Ignore private browsing storage errors
    }
  };

  const readLastStaleReload = () => {
    try {
      const raw = window.sessionStorage?.getItem(STALE_RELOAD_STORAGE_KEY);
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  };

  const markStaleReload = (timestamp) => {
    try {
      window.sessionStorage?.setItem(STALE_RELOAD_STORAGE_KEY, String(timestamp));
    } catch {
      // Ignore private browsing storage errors
    }
  };

  const clearCountdown = () => {
    if (countdownTimer !== null) {
      window.clearInterval(countdownTimer);
      countdownTimer = null;
    }
  };

  const performVersionReload = (serverVersion) => {
    clearCountdown();
    markReloaded(serverVersion);
    window.location.reload();
  };

  const performStaleReload = (now) => {
    clearCountdown();
    markStaleReload(now);
    window.location.reload();
  };

  const hideBanner = () => {
    clearCountdown();
    bannerMode = '';
    if (!bannerEl) return;
    bannerEl.classList.remove('is-visible');
    const elToRemove = bannerEl;
    bannerEl = null;
    bannerMsgEl = null;
    window.setTimeout(() => {
      if (elToRemove.parentNode) {
        elToRemove.parentNode.removeChild(elToRemove);
      }
    }, 280);
  };

  const setBannerCopy = (mode, secondsLeft) => {
    if (!bannerMsgEl) return;
    if (mode === 'countdown') {
      bannerMsgEl.textContent = `New site update ready — refreshing in ${secondsLeft}s`;
    } else {
      bannerMsgEl.textContent = 'New site update ready — finish your request, then tap Refresh';
    }
  };

  const showUpdateBanner = ({ serverVersion, mode }) => {
    if (bannerEl && bannerServerVersion === serverVersion && bannerMode === mode) {
      return;
    }

    clearCountdown();
    bannerServerVersion = serverVersion;
    bannerMode = mode;

    if (!bannerEl) {
      const bar = document.createElement('div');
      bar.id = 'ersa-update-banner';
      bar.className = 'ersa-update-banner';
      bar.setAttribute('role', 'status');
      bar.setAttribute('aria-live', 'polite');

      const msg = document.createElement('p');
      msg.className = 'ersa-update-banner-text';

      const actions = document.createElement('div');
      actions.className = 'ersa-update-banner-actions';

      const refreshBtn = document.createElement('button');
      refreshBtn.type = 'button';
      refreshBtn.className = 'ersa-update-banner-btn-primary';
      refreshBtn.textContent = 'Refresh Now';
      refreshBtn.addEventListener('click', () => {
        performVersionReload(bannerServerVersion);
      });

      const laterBtn = document.createElement('button');
      laterBtn.type = 'button';
      laterBtn.className = 'ersa-update-banner-btn-later';
      laterBtn.textContent = 'Later';
      laterBtn.addEventListener('click', () => {
        dismissedVersion = bannerServerVersion;
        hideBanner();
      });

      actions.appendChild(refreshBtn);
      actions.appendChild(laterBtn);
      bar.appendChild(msg);
      bar.appendChild(actions);
      document.body.appendChild(bar);

      bannerEl = bar;
      bannerMsgEl = msg;

      window.requestAnimationFrame(() => {
        if (bannerEl === bar) {
          bar.classList.add('is-visible');
        }
      });
    }

    if (mode === 'countdown') {
      countdownRemaining = Math.max(1, Math.round(countdownSeconds));
      setBannerCopy('countdown', countdownRemaining);

      countdownTimer = window.setInterval(() => {
        // If customer started filling out a booking form mid-countdown, pause auto-refresh
        if (Boolean(isDirty())) {
          clearCountdown();
          bannerMode = 'manual';
          setBannerCopy('manual', 0);
          return;
        }
        countdownRemaining -= 1;
        if (countdownRemaining <= 0) {
          performVersionReload(bannerServerVersion);
          return;
        }
        setBannerCopy('countdown', countdownRemaining);
      }, 1000);
    } else {
      setBannerCopy('manual', 0);
    }
  };

  const maybeReloadIfStale = ({ awaySince, now = Date.now() }) => {
    if (
      shouldReloadForStaleSession({
        awaySince,
        now,
        thresholdMs: awayThresholdMs,
        lastStaleReloadAt: readLastStaleReload(),
        cooldownMs: STALE_RELOAD_COOLDOWN_MS,
        isDirty: Boolean(isDirty()),
      })
    ) {
      performStaleReload(now);
      return true;
    }
    return false;
  };

  const checkForUpdate = async ({ force = false, trigger = 'return' } = {}) => {
    if (!currentVersion || inFlight) return false;
    const now = Date.now();
    if (!isVersionCheckDue({ lastCheckedAt, now, force })) return false;

    inFlight = true;
    lastCheckedAt = now;

    try {
      const res = await fetch(`/api/version?_t=${now}`, {
        method: 'GET',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return false;
      const data = await res.json();
      const serverVersion = normalizeAppVersion(data?.version);
      const action = decideVersionUpdateAction({
        currentVersion,
        serverVersion,
        lastReloadedVersion: readLastReloaded(),
        dismissedVersion,
        isDirty: Boolean(isDirty()),
        trigger,
      });

      if (action === 'reload-now') {
        performVersionReload(serverVersion);
        return true;
      }
      if (action === 'notify-countdown') {
        showUpdateBanner({ serverVersion, mode: 'countdown' });
        return true;
      }
      if (action === 'notify-manual') {
        showUpdateBanner({ serverVersion, mode: 'manual' });
        return true;
      }
      return false;
    } catch {
      // Ignore transient offline/network errors
      return false;
    } finally {
      inFlight = false;
    }
  };

  const onUserActivity = () => {
    const now = Date.now();
    if (maybeReloadIfStale({ awaySince: lastActivityAt, now })) return;
    if (now - lastActivityRecordAt >= 1000) {
      lastActivityAt = now;
      lastActivityRecordAt = now;
    }
  };

  const onPageShow = (event) => {
    if (event?.persisted) {
      const now = Date.now();
      const awaySince = hiddenAt > 0 ? Math.min(hiddenAt, lastActivityAt) : lastActivityAt;
      hiddenAt = 0;
      if (maybeReloadIfStale({ awaySince, now })) return;
      lastActivityAt = now;
      lastActivityRecordAt = now;
      void checkForUpdate({ force: true, trigger: 'return' });
    }
  };

  const onVisibilityChange = () => {
    const now = Date.now();
    if (document.visibilityState === 'hidden') {
      if (!hiddenAt) hiddenAt = now;
      return;
    }
    if (document.visibilityState === 'visible') {
      const awaySince = hiddenAt > 0 ? Math.min(hiddenAt, lastActivityAt) : lastActivityAt;
      const wasHiddenMs = hiddenAt > 0 ? now - hiddenAt : 0;
      hiddenAt = 0;
      if (maybeReloadIfStale({ awaySince, now })) return;
      lastActivityAt = now;
      lastActivityRecordAt = now;
      void checkForUpdate({ force: wasHiddenMs >= 10_000, trigger: 'return' });
    }
  };

  const onFocus = () => {
    const now = Date.now();
    const awaySince = hiddenAt > 0 ? Math.min(hiddenAt, lastActivityAt) : lastActivityAt;
    if (maybeReloadIfStale({ awaySince, now })) return;
    void checkForUpdate({ force: false, trigger: 'return' });
  };

  window.addEventListener('pageshow', onPageShow);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', onFocus);
  window.addEventListener('pointerdown', onUserActivity, { passive: true });
  window.addEventListener('keydown', onUserActivity, { passive: true });
  window.addEventListener('touchstart', onUserActivity, { passive: true });
  window.addEventListener('scroll', onUserActivity, { passive: true });

  // Initial check shortly after paint in case a proxy/WebView served stale HTML
  const initialTimer = window.setTimeout(() => {
    void checkForUpdate({ force: true, trigger: 'return' });
  }, 1500);

  // Periodic background check while actively browsing:
  // refreshes idle open tabs after threshold, or notifies active users of live releases.
  const activePollTimer = window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const now = Date.now();
    if (maybeReloadIfStale({ awaySince: lastActivityAt, now })) return;
    void checkForUpdate({ force: true, trigger: 'active' });
  }, activePollIntervalMs);

  return () => {
    clearCountdown();
    window.clearTimeout(initialTimer);
    window.clearInterval(activePollTimer);
    window.removeEventListener('pageshow', onPageShow);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('pointerdown', onUserActivity);
    window.removeEventListener('keydown', onUserActivity);
    window.removeEventListener('touchstart', onUserActivity);
    window.removeEventListener('scroll', onUserActivity);
    if (bannerEl && bannerEl.parentNode) {
      bannerEl.parentNode.removeChild(bannerEl);
      bannerEl = null;
      bannerMsgEl = null;
    }
  };
}
