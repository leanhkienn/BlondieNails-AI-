import crypto from 'node:crypto';

export const SESSION_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes per browser session
export const IP_HOUR_WINDOW_MS = 60 * 60 * 1000; // 1 hour sliding window per IP
export const IP_HOUR_MAX_REQUESTS = 2; // Friendly for shared home/studio Wi-Fi or mobile NAT
export const IP_DAY_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours sliding window per IP
export const IP_DAY_MAX_REQUESTS = 4;
export const DUPLICATE_WINDOW_MS = 30 * 60 * 1000; // 30 minutes duplicate submission guard
export const MIN_HUMAN_FILL_MS = 1800; // 1.8s minimum form fill duration
const MAX_TRACKED_KEYS = 10000;

/**
 * Normalizes a client IP string (strips IPv4-mapped IPv6 prefix and whitespace).
 * @param {string} rawIp
 */
export function normalizeClientIp(rawIp) {
  const ip = String(rawIp || '').trim();
  if (!ip) return 'unknown';
  return ip.replace(/^::ffff:/i, '').slice(0, 64);
}

/**
 * Parses a specific cookie value from a Cookie header safely.
 * @param {string | undefined} cookieHeader
 * @param {string} name
 */
export function parseCookieValue(cookieHeader, name) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return part.slice(idx + 1).trim();
    }
  }
  return '';
}

/**
 * Creates a privacy-preserving, bounded-memory server-side anti-spam & rate limiter
 * for booking time requests (HMAC-hashed IP sliding windows + signed HttpOnly session cookie
 * + honeypot + human fill-time check + duplicate fingerprint guard).
 * @param {{ secret?: string | Buffer, nowFn?: () => number }} [options]
 */
export function createBookingRateLimiter({ secret, nowFn = () => Date.now() } = {}) {
  const hmacSecret =
    secret && String(secret).length >= 16
      ? String(secret)
      : crypto.randomBytes(32).toString('hex');

  /** @type {Map<string, number[]>} */
  const ipHistory = new Map();
  /** @type {Map<string, number>} */
  const duplicateFingerprints = new Map();

  function hashIdentifier(namespace, value) {
    return crypto
      .createHmac('sha256', hmacSecret)
      .update(`${namespace}:${String(value || '').trim().toLowerCase()}`)
      .digest('hex')
      .slice(0, 32);
  }

  function signSessionToken(submittedAtMs) {
    const ts = String(Math.floor(Number(submittedAtMs) || nowFn()));
    const nonce = crypto.randomBytes(8).toString('hex');
    const body = `${ts}.${nonce}`;
    const sig = crypto
      .createHmac('sha256', hmacSecret)
      .update(`br_sess:${body}`)
      .digest('base64url');
    return `${body}.${sig}`;
  }

  function verifySessionToken(token) {
    if (!token || typeof token !== 'string' || token.length > 160) return null;
    const segments = token.split('.');
    if (segments.length !== 3) return null;
    const [tsStr, nonce, providedSig] = segments;
    if (!/^\d{10,16}$/.test(tsStr) || !/^[a-f0-9]{16}$/.test(nonce) || !providedSig) {
      return null;
    }
    const expectedSig = crypto
      .createHmac('sha256', hmacSecret)
      .update(`br_sess:${tsStr}.${nonce}`)
      .digest('base64url');
    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const submittedAt = Number(tsStr);
    if (!Number.isFinite(submittedAt) || submittedAt <= 0) return null;
    return { submittedAt };
  }

  function pruneMaps(now) {
    if (ipHistory.size > MAX_TRACKED_KEYS) {
      for (const [key, stamps] of ipHistory.entries()) {
        const recent = stamps.filter((t) => now - t < IP_DAY_WINDOW_MS);
        if (recent.length === 0) ipHistory.delete(key);
        else ipHistory.set(key, recent);
      }
      while (ipHistory.size > MAX_TRACKED_KEYS) {
        const firstKey = ipHistory.keys().next().value;
        if (!firstKey) break;
        ipHistory.delete(firstKey);
      }
    }

    if (duplicateFingerprints.size > MAX_TRACKED_KEYS) {
      for (const [key, stamp] of duplicateFingerprints.entries()) {
        if (now - stamp >= DUPLICATE_WINDOW_MS) duplicateFingerprints.delete(key);
      }
      while (duplicateFingerprints.size > MAX_TRACKED_KEYS) {
        const firstKey = duplicateFingerprints.keys().next().value;
        if (!firstKey) break;
        duplicateFingerprints.delete(firstKey);
      }
    }
  }

  function getSessionBlock(sessionToken, now) {
    const parsed = verifySessionToken(sessionToken);
    if (!parsed) return null;
    const elapsed = now - parsed.submittedAt;
    if (elapsed >= 0 && elapsed < SESSION_COOLDOWN_MS) {
      const retryAfterSec = Math.max(1, Math.ceil((SESSION_COOLDOWN_MS - elapsed) / 1000));
      return {
        reason: 'session_cooldown',
        retryAfterSec,
        submittedAt: parsed.submittedAt,
        message: 'You already submitted a time request recently. Please DM @theblondie.nails on Instagram if you need to adjust your slots.',
      };
    }
    return null;
  }

  function getIpBlock(ip, now) {
    const ipHash = hashIdentifier('ip', normalizeClientIp(ip));
    const stamps = (ipHistory.get(ipHash) || []).filter((t) => now - t < IP_DAY_WINDOW_MS);
    if (stamps.length === 0) {
      ipHistory.delete(ipHash);
      return { ipHash, stamps: [], blocked: null };
    }
    ipHistory.set(ipHash, stamps);

    const lastHour = stamps.filter((t) => now - t < IP_HOUR_WINDOW_MS);
    if (lastHour.length >= IP_HOUR_MAX_REQUESTS) {
      const oldestInHour = lastHour[0];
      const retryAfterSec = Math.max(1, Math.ceil((IP_HOUR_WINDOW_MS - (now - oldestInHour)) / 1000));
      return {
        ipHash,
        stamps,
        blocked: {
          reason: 'ip_rate_limit',
          retryAfterSec,
          message: 'Too many requests from this network in a short time. Please wait a bit or message @theblondie.nails on Instagram.',
        },
      };
    }

    if (stamps.length >= IP_DAY_MAX_REQUESTS) {
      const oldestInDay = stamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((IP_DAY_WINDOW_MS - (now - oldestInDay)) / 1000));
      return {
        ipHash,
        stamps,
        blocked: {
          reason: 'ip_daily_limit',
          retryAfterSec,
          message: 'Daily request limit reached for this network. Please message @theblondie.nails directly on Instagram.',
        },
      };
    }

    return { ipHash, stamps, blocked: null };
  }

  /**
   * Read-only status check used when opening /book so returning visitors see their active cooldown.
   * @param {{ ip?: string, sessionToken?: string }} input
   */
  function checkStatus({ ip = '', sessionToken = '' } = {}) {
    const now = nowFn();
    const sessionBlock = getSessionBlock(sessionToken, now);
    if (sessionBlock) {
      return {
        allowed: false,
        reason: sessionBlock.reason,
        retryAfterSec: sessionBlock.retryAfterSec,
        submittedAt: sessionBlock.submittedAt,
        message: sessionBlock.message,
      };
    }
    const { blocked } = getIpBlock(ip, now);
    if (blocked) {
      return {
        allowed: false,
        reason: blocked.reason,
        retryAfterSec: blocked.retryAfterSec,
        submittedAt: null,
        message: blocked.message,
      };
    }
    return { allowed: true, reason: null, retryAfterSec: 0, submittedAt: null, message: '' };
  }

  /**
   * Validates bot signals + rate limits and records the submission atomically.
   * @param {{
   *   ip?: string,
   *   sessionToken?: string,
   *   honeypot?: string,
   *   elapsedMs?: number,
   *   contact?: string,
   *   slots?: string[],
   * }} input
   */
  function authorizeSubmission({
    ip = '',
    sessionToken = '',
    honeypot = '',
    elapsedMs = MIN_HUMAN_FILL_MS,
    contact = '',
    slots = [],
  } = {}) {
    const now = nowFn();
    pruneMaps(now);

    if (String(honeypot || '').trim().length > 0) {
      return {
        allowed: false,
        statusCode: 400,
        reason: 'honeypot',
        retryAfterSec: 60,
        message: 'Unable to process this request. Please message @theblondie.nails on Instagram.',
        sessionToken: null,
      };
    }

    const numericElapsed = Number(elapsedMs);
    if (!Number.isFinite(numericElapsed) || numericElapsed < MIN_HUMAN_FILL_MS) {
      return {
        allowed: false,
        statusCode: 429,
        reason: 'too_fast',
        retryAfterSec: 5,
        message: 'Please take a moment to review your selected slots before submitting.',
        sessionToken: null,
      };
    }

    const sessionBlock = getSessionBlock(sessionToken, now);
    if (sessionBlock) {
      return {
        allowed: false,
        statusCode: 429,
        reason: sessionBlock.reason,
        retryAfterSec: sessionBlock.retryAfterSec,
        message: sessionBlock.message,
        sessionToken: null,
      };
    }

    const { ipHash, stamps, blocked } = getIpBlock(ip, now);
    if (blocked) {
      return {
        allowed: false,
        statusCode: 429,
        reason: blocked.reason,
        retryAfterSec: blocked.retryAfterSec,
        message: blocked.message,
        sessionToken: null,
      };
    }

    const normalizedContact = String(contact || '').trim().toLowerCase();
    const normalizedSlots = Array.isArray(slots)
      ? slots.map((s) => String(s || '').trim()).filter(Boolean).sort().join('|')
      : '';
    if (normalizedContact && normalizedSlots) {
      const dupHash = hashIdentifier('dup', `${normalizedContact}::${normalizedSlots}`);
      const prevDup = duplicateFingerprints.get(dupHash);
      if (prevDup && now - prevDup < DUPLICATE_WINDOW_MS) {
        const retryAfterSec = Math.max(1, Math.ceil((DUPLICATE_WINDOW_MS - (now - prevDup)) / 1000));
        return {
          allowed: false,
          statusCode: 429,
          reason: 'duplicate',
          retryAfterSec,
          message: 'Those exact appointment times were already submitted. Please DM @theblondie.nails on Instagram if you need any updates.',
          sessionToken: null,
        };
      }
      duplicateFingerprints.set(dupHash, now);
    }

    stamps.push(now);
    ipHistory.set(ipHash, stamps);

    return {
      allowed: true,
      statusCode: 200,
      reason: null,
      retryAfterSec: 0,
      message: '',
      sessionToken: signSessionToken(now),
      cooldownSec: Math.round(SESSION_COOLDOWN_MS / 1000),
    };
  }

  return {
    signSessionToken,
    verifySessionToken,
    checkStatus,
    authorizeSubmission,
  };
}
