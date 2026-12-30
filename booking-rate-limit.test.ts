import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SESSION_COOLDOWN_MS,
  IP_HOUR_WINDOW_MS,
  MIN_HUMAN_FILL_MS,
  normalizeClientIp,
  parseCookieValue,
  createBookingRateLimiter,
} from './booking-rate-limit.js';

test('normalizeClientIp and parseCookieValue handle IPv4-mapped IPv6 and cookies safely', () => {
  assert.equal(normalizeClientIp('::ffff:192.0.2.10'), '192.0.2.10');
  assert.equal(normalizeClientIp(''), 'unknown');
  assert.equal(parseCookieValue('foo=bar; blondie_br_session=abc.123.sig; theme=light', 'blondie_br_session'), 'abc.123.sig');
  assert.equal(parseCookieValue('foo=bar', 'missing'), '');
});

test('createBookingRateLimiter enforces honeypot, human fill time, signed session cooldown, and IP limits', () => {
  let clock = 1_700_000_000_000;
  const limiter = createBookingRateLimiter({
    secret: 'unit-test-secret-key-at-least-32-chars',
    nowFn: () => clock,
  });

  // 1. Honeypot triggered -> rejected
  const botRes = limiter.authorizeSubmission({
    ip: '198.51.100.5',
    honeypot: 'http://spam.example',
    elapsedMs: 5000,
    contact: '@bot',
    slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'],
  });
  assert.equal(botRes.allowed, false);
  assert.equal(botRes.reason, 'honeypot');

  // 2. Too fast (< MIN_HUMAN_FILL_MS) -> rejected
  const fastRes = limiter.authorizeSubmission({
    ip: '198.51.100.5',
    honeypot: '',
    elapsedMs: MIN_HUMAN_FILL_MS - 500,
    contact: '@fast',
    slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'],
  });
  assert.equal(fastRes.allowed, false);
  assert.equal(fastRes.reason, 'too_fast');

  // 3. Legitimate first submission succeeds and returns signed session token
  const first = limiter.authorizeSubmission({
    ip: '198.51.100.5',
    honeypot: '',
    elapsedMs: 4200,
    contact: '@sarah.nails',
    slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'],
  });
  assert.equal(first.allowed, true);
  assert.ok(first.sessionToken && first.sessionToken.split('.').length === 3);

  // 4. Tampered session token fails verification
  assert.equal(limiter.verifySessionToken(`${first.sessionToken}tampered`), null);
  assert.ok(limiter.verifySessionToken(first.sessionToken));

  // 5. Same session trying again within 30 minutes is blocked
  const repeatSession = limiter.authorizeSubmission({
    ip: '198.51.100.99', // even on a different IP (e.g. switched Wi-Fi -> 5G)
    sessionToken: first.sessionToken || '',
    honeypot: '',
    elapsedMs: 4000,
    contact: '@sarah.nails',
    slots: ['Sat, Jan 16, 2027 · 2:00 PM – 5:00 PM ET'],
  });
  assert.equal(repeatSession.allowed, false);
  assert.equal(repeatSession.reason, 'session_cooldown');
  assert.ok(repeatSession.retryAfterSec > 0);

  // 6. Duplicate contact+slots from a fresh session/IP within 30 minutes is blocked
  const dupRes = limiter.authorizeSubmission({
    ip: '203.0.113.42',
    sessionToken: '',
    honeypot: '',
    elapsedMs: 3500,
    contact: '@sarah.nails',
    slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'],
  });
  assert.equal(dupRes.allowed, false);
  assert.equal(dupRes.reason, 'duplicate');

  // 7. Second distinct visitor on same shared Wi-Fi IP succeeds, third within 1 hour is IP rate-limited
  const secondOnWifi = limiter.authorizeSubmission({
    ip: '198.51.100.5',
    honeypot: '',
    elapsedMs: 3000,
    contact: '@friend.nails',
    slots: ['Sat, Jan 16, 2027 · 10:00 AM – 1:00 PM ET'],
  });
  assert.equal(secondOnWifi.allowed, true);

  const thirdOnWifi = limiter.authorizeSubmission({
    ip: '198.51.100.5',
    honeypot: '',
    elapsedMs: 3000,
    contact: '@third.nails',
    slots: ['Sun, Jan 17, 2027 · 1:00 PM – 4:00 PM ET'],
  });
  assert.equal(thirdOnWifi.allowed, false);
  assert.equal(thirdOnWifi.reason, 'ip_rate_limit');

  // 8. After session cooldown + IP hour window elapses, visitor is allowed again
  clock += Math.max(SESSION_COOLDOWN_MS, IP_HOUR_WINDOW_MS) + 1000;
  const statusAfter = limiter.checkStatus({
    ip: '198.51.100.5',
    sessionToken: first.sessionToken || '',
  });
  assert.equal(statusAfter.allowed, true);
});
