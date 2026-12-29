import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_TIMEZONE,
  checkEasternTimeZone,
  formatFriendlyTimeZoneName,
  formatStudioTime,
  getTimeZoneOffsetMinutes,
} from './public/timezone-check.js';

test('checkEasternTimeZone recognizes US/Canada Eastern timezones as Eastern', () => {
  const winterDate = new Date('2026-12-29T20:00:00Z');
  for (const tz of ['America/New_York', 'America/Detroit', 'America/Toronto', 'US/Eastern']) {
    const res = checkEasternTimeZone(tz, winterDate);
    assert.equal(res.isEastern, true, `Expected ${tz} to be treated as Eastern`);
    assert.equal(res.offsetDiffMinutes, 0);
  }
});

test('checkEasternTimeZone flags non-Eastern timezones with accurate offsets and friendly labels', () => {
  const winterDate = new Date('2026-12-29T20:00:00Z'); // 3:00 PM EST (-300), 12:00 PM PST (-480)
  const pacific = checkEasternTimeZone('America/Los_Angeles', winterDate);
  assert.equal(pacific.isEastern, false);
  assert.equal(pacific.offsetDiffMinutes, -180);
  assert.match(pacific.friendlyZoneName, /Pacific/i);
  assert.match(pacific.studioTimeLabel, /3:00\s*PM\s*EST/i);

  const central = checkEasternTimeZone('America/Chicago', winterDate);
  assert.equal(central.isEastern, false);
  assert.equal(central.offsetDiffMinutes, -60);

  const vietnam = checkEasternTimeZone('Asia/Ho_Chi_Minh', winterDate);
  assert.equal(vietnam.isEastern, false);
  assert.equal(vietnam.offsetDiffMinutes, 720);

  const london = checkEasternTimeZone('Europe/London', winterDate);
  assert.equal(london.isEastern, false);
  assert.equal(london.offsetDiffMinutes, 300);
});

test('checkEasternTimeZone handles Daylight Saving Time correctly in summer', () => {
  const summerDate = new Date('2026-07-15T18:00:00Z'); // 2:00 PM EDT (-240)
  assert.equal(getTimeZoneOffsetMinutes(STUDIO_TIMEZONE, summerDate), -240);
  assert.match(formatStudioTime(summerDate), /2:00\s*PM\s*EDT/i);

  const phoenix = checkEasternTimeZone('America/Phoenix', summerDate); // MST (-420), 3h behind EDT
  assert.equal(phoenix.isEastern, false);
  assert.equal(phoenix.offsetDiffMinutes, -180);
});

test('checkEasternTimeZone fails gracefully on invalid or empty timezone values', () => {
  const invalid = checkEasternTimeZone('Mars/Olympus_Mons', new Date('2026-12-29T20:00:00Z'));
  assert.equal(invalid.isEastern, true);
  assert.equal(formatFriendlyTimeZoneName('Mars/Olympus_Mons'), 'Olympus Mons');

  const empty = checkEasternTimeZone('', new Date('2026-12-29T20:00:00Z'));
  assert.equal(empty.isEastern, true);
});
