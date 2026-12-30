import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { PAGE_ROUTES } from './public/liquid-router.js';
import {
  SESSION_COOLDOWN_MS,
  createBookingRateLimiter,
  parseCookieValue,
} from './booking-rate-limit.js';

const BOOKING_SESSION_COOKIE = 'blondie_br_session';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PUBLIC_DIR = path.join(__dirname, 'public');
export const DIST_DIR = path.join(__dirname, 'dist');

function getLatestSourceMtimeMs(dir) {
  let latest = 0;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === '.html' || ext === '.js' || ext === '.css') {
        const stat = fs.statSync(path.join(dir, entry.name));
        if (stat.mtimeMs > latest) latest = stat.mtimeMs;
      }
    }
  } catch {
    return 0;
  }
  return latest;
}

export function resolveStaticDir() {
  const distIndex = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(distIndex)) {
    return PUBLIC_DIR;
  }
  if (process.env.NODE_ENV === 'production') {
    return DIST_DIR;
  }
  try {
    const distMtime = fs.statSync(distIndex).mtimeMs;
    const publicMtime = getLatestSourceMtimeMs(PUBLIC_DIR);
    return distMtime >= publicMtime ? DIST_DIR : PUBLIC_DIR;
  } catch {
    return PUBLIC_DIR;
  }
}

export function createApp({ staticDir, rateLimiter } = {}) {
  const app = express();
  const activeStaticDir = staticDir || resolveStaticDir();
  const bookingLimiter =
    rateLimiter ||
    createBookingRateLimiter({
      secret: process.env.BOOKING_RATE_LIMIT_SECRET,
    });

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
    if (req.secure || forwardedProto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send('User-agent: *\nAllow: /\nDisallow: /insights\nDisallow: /api/\n');
  });

  app.get('/api/maps-config', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      apiKey: process.env.VITE_GOOGLE_MAPS_API_KEY || '',
    });
  });

  app.get('/firebase-applet-config.json', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(__dirname, 'firebase-applet-config.json'));
  });

  app.get('/api/booking-requests/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const sessionToken = parseCookieValue(req.headers.cookie, BOOKING_SESSION_COOKIE);
    const status = bookingLimiter.checkStatus({
      ip: req.ip || req.socket?.remoteAddress || '',
      sessionToken,
    });
    res.json(status);
  });

  app.post('/api/booking-requests/authorize', express.json({ limit: '16kb' }), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    const requestedWith = String(req.headers['x-requested-with'] || '').toLowerCase();
    const originHeader = String(req.headers.origin || '').trim();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    if (originHeader) {
      try {
        const originHost = new URL(originHeader).host.toLowerCase();
        if (expectedHost && originHost !== expectedHost) {
          return res.status(403).json({
            allowed: false,
            reason: 'invalid_origin',
            retryAfterSec: 0,
            message: 'Invalid request origin.',
          });
        }
      } catch {
        return res.status(403).json({
          allowed: false,
          reason: 'invalid_origin',
          retryAfterSec: 0,
          message: 'Invalid request origin.',
        });
      }
    }
    if (requestedWith !== 'fetch') {
      return res.status(400).json({
        allowed: false,
        reason: 'missing_header',
        retryAfterSec: 0,
        message: 'Invalid request format.',
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const honeypot = typeof body.website === 'string' ? body.website : '';
    const elapsedMs = typeof body.elapsedMs === 'number' ? body.elapsedMs : Number(body.elapsedMs);
    const contact = typeof body.contact === 'string' ? body.contact.slice(0, 120) : '';
    const slots = Array.isArray(body.slots)
      ? body.slots.filter((s) => typeof s === 'string').slice(0, 3)
      : [];

    const sessionToken = parseCookieValue(req.headers.cookie, BOOKING_SESSION_COOKIE);
    const decision = bookingLimiter.authorizeSubmission({
      ip: req.ip || req.socket?.remoteAddress || '',
      sessionToken,
      honeypot,
      elapsedMs,
      contact,
      slots,
    });

    if (!decision.allowed) {
      if (decision.retryAfterSec > 0) {
        res.setHeader('Retry-After', String(decision.retryAfterSec));
      }
      return res.status(decision.statusCode || 429).json({
        allowed: false,
        reason: decision.reason,
        retryAfterSec: decision.retryAfterSec,
        message: decision.message,
      });
    }

    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
    const isHttps = req.secure || forwardedProto === 'https';
    const maxAgeSec = Math.round(SESSION_COOLDOWN_MS / 1000);
    const cookieParts = [
      `${BOOKING_SESSION_COOKIE}=${decision.sessionToken}`,
      'Path=/',
      `Max-Age=${maxAgeSec}`,
      'HttpOnly',
      isHttps ? 'Secure; SameSite=None; Partitioned' : 'SameSite=Lax',
    ];
    res.setHeader('Set-Cookie', cookieParts.join('; '));

    return res.status(200).json({
      allowed: true,
      cooldownSec: decision.cooldownSec,
    });
  });

  app.use(
    express.static(activeStaticDir, {
      index: 'index.html',
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=604800');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  const pagePaths = PAGE_ROUTES.map((route) => route.path);
  app.get(pagePaths, (req, res) => {
    if (req.path === '/insights' || req.path === '/insights/') {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      res.setHeader('Cache-Control', 'no-store');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
    res.sendFile(path.join(activeStaticDir, 'index.html'));
  });

  return app;
}

const isMainModule =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`The Blondie Nails server running at http://${host}:${port}`);
  });
}
