import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AWAY_REFRESH_THRESHOLD_MS,
  STALE_RELOAD_COOLDOWN_MS,
  normalizeAppVersion,
  shouldReloadForNewVersion,
  decideVersionUpdateAction,
  shouldReloadForStaleSession,
  isVersionCheckDue,
} from './public/version-check.js';

test('normalizeAppVersion rejects empty values and unreplaced build placeholders', () => {
  assert.equal(normalizeAppVersion('__APP_VERSION__'), '');
  assert.equal(normalizeAppVersion('   '), '');
  assert.equal(normalizeAppVersion(null), '');
  assert.equal(normalizeAppVersion('a1b2c3d4e5f6'), 'a1b2c3d4e5f6');
});

test('shouldReloadForNewVersion triggers only on genuinely newer versions, guards loops, and protects unsaved forms', () => {
  assert.equal(
    shouldReloadForNewVersion({ currentVersion: 'v1', serverVersion: 'v1' }),
    false,
  );
  assert.equal(
    shouldReloadForNewVersion({ currentVersion: 'v1', serverVersion: 'v2' }),
    true,
  );
  // Prevents reload loop if proxy keeps serving stale HTML after one reload attempt
  assert.equal(
    shouldReloadForNewVersion({
      currentVersion: 'v1',
      serverVersion: 'v2',
      lastReloadedVersion: 'v2',
    }),
    false,
  );
  // Does not wipe out in-progress user form edits
  assert.equal(
    shouldReloadForNewVersion({
      currentVersion: 'v1',
      serverVersion: 'v2',
      isDirty: true,
    }),
    false,
  );
  // Ignores placeholder or empty versions
  assert.equal(
    shouldReloadForNewVersion({
      currentVersion: '__APP_VERSION__',
      serverVersion: 'v2',
    }),
    false,
  );
});

test('decideVersionUpdateAction distinguishes returning users from active users and respects dirty forms & dismissal', () => {
  // Returning user with clean form -> immediate silent reload
  assert.equal(
    decideVersionUpdateAction({
      currentVersion: 'v1',
      serverVersion: 'v2',
      trigger: 'return',
      isDirty: false,
    }),
    'reload-now',
  );

  // Returning user with unsaved booking form -> manual banner, never wipes input
  assert.equal(
    decideVersionUpdateAction({
      currentVersion: 'v1',
      serverVersion: 'v2',
      trigger: 'return',
      isDirty: true,
    }),
    'notify-manual',
  );

  // Actively browsing user with clean form -> heads-up countdown banner
  assert.equal(
    decideVersionUpdateAction({
      currentVersion: 'v1',
      serverVersion: 'v2',
      trigger: 'active',
      isDirty: false,
    }),
    'notify-countdown',
  );

  // Actively browsing user filling out form -> manual banner (no auto-countdown)
  assert.equal(
    decideVersionUpdateAction({
      currentVersion: 'v1',
      serverVersion: 'v2',
      trigger: 'active',
      isDirty: true,
    }),
    'notify-manual',
  );

  // Active user clicked "Later" for v2 -> do not nag again during active polling for v2
  assert.equal(
    decideVersionUpdateAction({
      currentVersion: 'v1',
      serverVersion: 'v2',
      dismissedVersion: 'v2',
      trigger: 'active',
      isDirty: false,
    }),
    'none',
  );

  // Even if user clicked "Later" for v2, when they later leave and return cleanly -> reload immediately
  assert.equal(
    decideVersionUpdateAction({
      currentVersion: 'v1',
      serverVersion: 'v2',
      dismissedVersion: 'v2',
      trigger: 'return',
      isDirty: false,
    }),
    'reload-now',
  );

  // Loop guard still blocks both active and return triggers
  assert.equal(
    decideVersionUpdateAction({
      currentVersion: 'v1',
      serverVersion: 'v2',
      lastReloadedVersion: 'v2',
      trigger: 'active',
    }),
    'none',
  );
});

test('shouldReloadForStaleSession refreshes after threshold away/idle while guarding forms and reload cooldown', () => {
  const start = 1_000_000;

  // Under threshold (29 min) -> no reload
  assert.equal(
    shouldReloadForStaleSession({
      awaySince: start,
      now: start + AWAY_REFRESH_THRESHOLD_MS - 60_000,
    }),
    false,
  );

  // At or past threshold (30 min) -> immediate reload
  assert.equal(
    shouldReloadForStaleSession({
      awaySince: start,
      now: start + AWAY_REFRESH_THRESHOLD_MS,
    }),
    true,
  );

  // Protects unsaved booking form even if away for > 30 min
  assert.equal(
    shouldReloadForStaleSession({
      awaySince: start,
      now: start + AWAY_REFRESH_THRESHOLD_MS + 10_000,
      isDirty: true,
    }),
    false,
  );

  // Enforces cooldown so stale reloads can never loop
  assert.equal(
    shouldReloadForStaleSession({
      awaySince: start,
      now: start + AWAY_REFRESH_THRESHOLD_MS + 10_000,
      lastStaleReloadAt: start + AWAY_REFRESH_THRESHOLD_MS,
      cooldownMs: STALE_RELOAD_COOLDOWN_MS,
    }),
    false,
  );

  // Once cooldown expires, stale reload is allowed again
  assert.equal(
    shouldReloadForStaleSession({
      awaySince: start,
      now: start + AWAY_REFRESH_THRESHOLD_MS + STALE_RELOAD_COOLDOWN_MS + 1,
      lastStaleReloadAt: start + AWAY_REFRESH_THRESHOLD_MS,
      cooldownMs: STALE_RELOAD_COOLDOWN_MS,
    }),
    true,
  );
});

test('isVersionCheckDue throttles routine checks while honoring forced bfcache restores', () => {
  assert.equal(isVersionCheckDue({ lastCheckedAt: 0, now: 1000 }), true);
  assert.equal(isVersionCheckDue({ lastCheckedAt: 1000, now: 30_000, minIntervalMs: 60_000 }), false);
  assert.equal(isVersionCheckDue({ lastCheckedAt: 1000, now: 61_000, minIntervalMs: 60_000 }), true);
  assert.equal(
    isVersionCheckDue({ lastCheckedAt: 50_000, now: 51_000, minIntervalMs: 60_000, force: true }),
    true,
  );
});
