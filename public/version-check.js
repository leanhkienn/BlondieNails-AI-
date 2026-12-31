/**
 * Pure freshness-check helpers + seamless auto-update watcher.
 * Ensures returning mobile tabs (iOS Safari, Chrome, Instagram WebView, bfcache)
 * automatically pick up newly deployed versions without manual refresh.
 */

export const VERSION_RELOAD_STORAGE_KEY = 'blondie_reloaded_version_v1';
export const VERSION_CHECK_INTERVAL_MS = 60 * 1000;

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
 * Determines whether the page should reload for a newer server version.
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
  const current = normalizeAppVersion(currentVersion);
  const incoming = normalizeAppVersion(serverVersion);
  const lastReloaded = normalizeAppVersion(lastReloadedVersion);

  if (!current || !incoming) return false;
  if (current === incoming) return false;
  if (isDirty) return false;
  if (lastReloaded && lastReloaded === incoming) return false;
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
 * Starts the automatic freshness watcher in the browser.
 * Checks `/api/version` on load, bfcache restore (`pageshow`), tab return (`visibilitychange`),
 * and window focus, seamlessly reloading once when a newer build is live.
 * @param {{ isDirty?: () => boolean }} [options]
 */
export function initAutoVersionRefresh({ isDirty = () => false } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const metaEl = document.querySelector('meta[name="app-version"]');
  const currentVersion = normalizeAppVersion(metaEl?.getAttribute('content'));
  if (!currentVersion) return () => {};

  let lastCheckedAt = 0;
  let inFlight = false;

  const readLastReloaded = () => {
    try {
      return window.sessionStorage?.getItem(VERSION_RELOAD_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  };

  const markReloaded = (ver) => {
    try {
      window.sessionStorage?.setItem(VERSION_RELOAD_STORAGE_KEY, ver);
    } catch {
      // Ignore private browsing storage errors
    }
  };

  const checkForUpdate = async ({ force = false } = {}) => {
    if (inFlight) return false;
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
      if (
        shouldReloadForNewVersion({
          currentVersion,
          serverVersion,
          lastReloadedVersion: readLastReloaded(),
          isDirty: Boolean(isDirty()),
        })
      ) {
        markReloaded(serverVersion);
        window.location.reload();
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

  const onPageShow = (event) => {
    if (event?.persisted) {
      void checkForUpdate({ force: true });
    }
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate({ force: false });
    }
  };

  const onFocus = () => {
    void checkForUpdate({ force: false });
  };

  window.addEventListener('pageshow', onPageShow);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', onFocus);

  // Run one initial check shortly after paint in case a proxy/WebView served stale HTML
  const initialTimer = window.setTimeout(() => {
    void checkForUpdate({ force: true });
  }, 1500);

  return () => {
    window.clearTimeout(initialTimer);
    window.removeEventListener('pageshow', onPageShow);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('focus', onFocus);
  };
}
