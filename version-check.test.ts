import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAppVersion,
  shouldReloadForNewVersion,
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

test('isVersionCheckDue throttles routine checks while honoring forced bfcache restores', () => {
  assert.equal(isVersionCheckDue({ lastCheckedAt: 0, now: 1000 }), true);
  assert.equal(isVersionCheckDue({ lastCheckedAt: 1000, now: 30_000, minIntervalMs: 60_000 }), false);
  assert.equal(isVersionCheckDue({ lastCheckedAt: 1000, now: 61_000, minIntervalMs: 60_000 }), true);
  assert.equal(
    isVersionCheckDue({ lastCheckedAt: 50_000, now: 51_000, minIntervalMs: 60_000, force: true }),
    true,
  );
});
