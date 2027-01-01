import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from './server.js';
import {
  PAGE_ROUTES,
  resolvePageFromLocation,
  getRoutePath,
  getTransitionDirection,
  computeDropletFlight,
} from './public/liquid-router.js';

test('liquid-router resolves paths, legacy hashes, directions, and droplet flight physics', () => {
  assert.equal(PAGE_ROUTES.length, 7);
  assert.equal(resolvePageFromLocation('/'), 'home');
  assert.equal(resolvePageFromLocation('/work'), 'work');
  assert.equal(resolvePageFromLocation('/work/'), 'work');
  assert.equal(resolvePageFromLocation('/estimator'), 'estimator');
  assert.equal(resolvePageFromLocation('/menu'), 'menu');
  assert.equal(resolvePageFromLocation('/parking'), 'parking');
  assert.equal(resolvePageFromLocation('/book'), 'book');
  assert.equal(resolvePageFromLocation('/insights'), 'insights');
  assert.equal(resolvePageFromLocation('/', '#price-list'), 'menu');
  assert.equal(resolvePageFromLocation('/', '#parking'), 'parking');
  assert.equal(resolvePageFromLocation('/unknown'), 'home');

  assert.equal(getRoutePath('home'), '/');
  assert.equal(getRoutePath('estimator'), '/estimator');
  assert.equal(getTransitionDirection('home', 'work'), 1);
  assert.equal(getTransitionDirection('parking', 'work'), -1);
  assert.equal(getTransitionDirection('menu', 'menu'), 0);

  const leftToRight = computeDropletFlight({ left: 10, width: 64 }, { left: 220, width: 88 });
  assert.equal(leftToRight.direction, 1);
  assert.ok(leftToRight.midWidth > 88, 'Droplet should stretch wider mid-flight');
  assert.ok(leftToRight.midScaleY < 1, 'Droplet should thin slightly vertically mid-flight');
  assert.ok(leftToRight.overshootX > 0, 'Droplet should overshoot slightly in travel direction');

  const rightToLeft = computeDropletFlight({ left: 260, width: 72 }, { left: 20, width: 64 });
  assert.equal(rightToLeft.direction, -1);
  assert.ok(rightToLeft.overshootX < 0);
});

test('Express static server serves multi-page routes, assets, and protects project root', async (t) => {
  const app = createApp();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  t.after(() => {
    server.close();
  });

  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  for (const route of PAGE_ROUTES) {
    const res = await fetch(`${baseUrl}${route.path}`);
    assert.equal(res.status, 200, `Expected 200 for route ${route.path}`);
  }

  const homeRes = await fetch(`${baseUrl}/`);
  const html = await homeRes.text();
  assert.match(html, /The Blondie Nails/);
  assert.match(html, /Playfair Display/);
  assert.match(html, /Nunito/);
  assert.match(html, /\/ersa-style\.css/);
  assert.match(html, /ersa-hero/);
  assert.match(html, /ersa-marquee-wrap/);
  assert.match(html, /ersa-footer-shell/);
  assert.match(html, /id="nav-drawer"/);
  assert.match(html, /Icy Glitter Ombré & Sage Tips/);
  assert.match(html, /Pink Aura & Chrome Star Set/);
  assert.match(html, /Builder Gel French Tips/);
  assert.match(html, /Blush Pink Chrome Set/);
  assert.match(html, /Rose Cat Eye & Star Glitter Set/);
  assert.match(html, /Milky Nude & Gold Chrome Cuffs/);
  assert.match(html, /Velvet Olive Cat Eye Set/);
  assert.match(html, /Free Removal/);
  assert.match(html, /Foreign or Our Set/);
  assert.match(html, /id="removal-options"/);
  assert.match(html, /data-page="home"/);
  assert.match(html, /data-page="work"/);
  assert.match(html, /data-page="estimator"/);
  assert.match(html, /data-page="menu"/);
  assert.match(html, /data-page="parking"/);
  assert.match(html, /data-page="book"/);
  assert.match(html, /198 Exchange St, Malden, MA 02148, United States/);
  assert.match(html, /Gateway Garage \(0\.2 mile away\)/);
  assert.match(html, /mapsQuery:\s*['"]Gateway Garage Malden['"]/);
  assert.doesNotMatch(html, /triggerWaterDrop/);
  assert.doesNotMatch(html, /backdrop-blur-/);
  assert.doesNotMatch(html, /lekien418@gmail\.com/i);
  assert.doesNotMatch(html, /\+1\s*\(\d{3}\)\s*\d{3}-\d{4}/);
  assert.doesNotMatch(html, /href="(tel|sms):/i);

  assert.equal(homeRes.headers.get('x-powered-by'), null);
  assert.equal(homeRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(homeRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(homeRes.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
  assert.equal(homeRes.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
  assert.match(homeRes.headers.get('cache-control') || '', /no-store/);
  assert.equal(homeRes.headers.get('pragma'), 'no-cache');

  const versionRes = await fetch(`${baseUrl}/api/version`);
  assert.equal(versionRes.status, 200);
  assert.match(versionRes.headers.get('cache-control') || '', /no-store/);
  const versionData = (await versionRes.json()) as { version: string };
  assert.ok(typeof versionData.version === 'string' && versionData.version.length >= 6);
  assert.ok(
    html.includes(`content="${versionData.version}"`),
    'Expected HTML app-version meta tag to match /api/version',
  );

  const insightsRes = await fetch(`${baseUrl}/insights`);
  assert.equal(insightsRes.status, 200);
  assert.equal(insightsRes.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
  assert.equal(insightsRes.headers.get('cache-control'), 'no-store');

  const robotsRes = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robotsRes.status, 200);
  const robotsTxt = await robotsRes.text();
  assert.match(robotsTxt, /Disallow:\s*\/insights/);
  assert.match(robotsTxt, /Disallow:\s*\/api\//);

  const cssRes = await fetch(`${baseUrl}/ersa-style.css`);
  assert.equal(cssRes.status, 200);
  assert.match(cssRes.headers.get('cache-control') || '', /no-store/);
  const versionedCssRes = await fetch(`${baseUrl}/ersa-style.css?v=${versionData.version}`);
  assert.equal(versionedCssRes.status, 200);
  assert.match(versionedCssRes.headers.get('cache-control') || '', /immutable/);
  const css = await cssRes.text();
  assert.match(css, /\.ersa-announcement/);
  assert.match(css, /\.ersa-hero/);
  assert.match(css, /\.ersa-marquee-wrap/);
  assert.match(css, /\.ersa-prefooter-notch/);
  assert.match(css, /\.ersa-footer-shell/);
  assert.match(css, /ersaEnterRight/);
  assert.doesNotMatch(css, /mask-composite:\s*xor/);
  assert.doesNotMatch(css, /background-attachment:\s*fixed/);

  const routerRes = await fetch(`${baseUrl}/liquid-router.js`);
  assert.equal(routerRes.status, 200);

  const iconRes = await fetch(`${baseUrl}/favicon.ico`);
  assert.equal(iconRes.status, 200);

  for (const asset of [
    '/assets/aistudio/IMG_6241_0084971b.mov',
    '/assets/aistudio/IMG_6241_0084971b.mp4',
    '/assets/aistudio/IMG_6241_0084971b.webm',
    '/assets/aistudio/IMG_6241_0084971b_poster.jpg',
    '/assets/work-icy-glitter-sage.png',
    '/assets/work-pink-aura-chrome.png',
    '/assets/apple-touch-icon.png',
    '/assets/hero-studio-desk.jpg',
    '/assets/hero-studio-gels.jpg',
    '/assets/aistudio/AF4A8A19-5BAD-409A-ADF6-56DD9A6380FA_9476c56d.jpeg',
    '/assets/aistudio/81F7E1A8-6DB7-4383-8F64-96CBDE33EA43_07bc7d74.jpeg',
    '/assets/aistudio/IMG_6680_3397e0da.jpeg',
    '/assets/aistudio/IMG_6374_92e6f766.jpeg',
    '/assets/aistudio/IMG_6239_456be3c7.jpeg',
  ]) {
    const res = await fetch(`${baseUrl}${asset}`);
    assert.equal(res.status, 200, `Expected 200 for ${asset}`);
  }

  assert.match(html, /id="hero-featured-video"/);
  assert.match(html, /\/assets\/aistudio\/IMG_6241_0084971b\.mov/);
  assert.match(html, /Affordable Nails/);
  assert.doesNotMatch(html, /Private Nails, Affordable Luxury/);
  assert.doesNotMatch(html, /blondie-editorial-hero\.jpg/);

  const mapsConfigRes = await fetch(`${baseUrl}/api/maps-config`);
  assert.equal(mapsConfigRes.status, 200);
  assert.equal(mapsConfigRes.headers.get('cache-control'), 'no-store');
  const mapsConfig = (await mapsConfigRes.json()) as { apiKey: string };
  assert.equal(typeof mapsConfig.apiKey, 'string');
  assert.match(html, /id="parking-map"/);
  assert.match(html, /id="insights"/);
  assert.match(html, /gmp_mcp_codeassist_v1_aistudio/);
  assert.doesNotMatch(html, /gmp_git_agentskills_v1/);

  const fbConfigRes = await fetch(`${baseUrl}/firebase-applet-config.json`);
  assert.equal(fbConfigRes.status, 200);
  assert.equal(fbConfigRes.headers.get('cache-control'), 'no-store');
  const fbConfig = (await fbConfigRes.json()) as { projectId: string; firestoreDatabaseId: string };
  assert.equal(fbConfig.projectId, 'zippy-abode-gdrm3');
  assert.ok(fbConfig.firestoreDatabaseId.length > 0);

  assert.match(html, /id="br-toggle-btn"/);
  assert.match(html, /Request a Custom Time/);
  assert.match(html, /id="booking-request-drawer"/);
  assert.match(html, /id="booking-request-form"/);
  assert.match(html, /id="br-website"/);
  assert.doesNotMatch(html, /id="br-new-request-btn"/);
  assert.doesNotMatch(html, /Submit Another Request/);
  assert.match(html, /id="owner-bookings-panel"/);
  assert.match(html, /id="sheets-confirm-modal"/);

  for (const mod of [
    '/click-analytics.js',
    '/firebase-tracker.js',
    '/booking-request-logic.js',
    '/google-sheets-sync.js',
  ]) {
    const modRes = await fetch(`${baseUrl}${mod}`);
    assert.equal(modRes.status, 200, `Expected 200 for ${mod}`);
    const modCode = await modRes.text();
    assert.doesNotMatch(modCode, /lekien418@gmail\.com/i);
    assert.doesNotMatch(modCode, /sourceMappingURL/);
  }

  for (const blocked of [
    '/package.json',
    '/server.js',
    '/booking-rate-limit.js',
    '/.env.example',
    '/firestore.rules',
    '/scripts/build-dist.mjs',
  ]) {
    const res = await fetch(`${baseUrl}${blocked}`);
    assert.equal(res.status, 404, `Expected 404 for ${blocked}`);
  }

  // Anti-spam & session cooldown API integration checks
  const statusBefore = await fetch(`${baseUrl}/api/booking-requests/status`);
  assert.equal(statusBefore.status, 200);
  const statusBeforeJson = (await statusBefore.json()) as { allowed: boolean };
  assert.equal(statusBeforeJson.allowed, true);

  const missingHeaderRes = await fetch(`${baseUrl}/api/booking-requests/authorize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ elapsedMs: 5000, contact: '@test', slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'] }),
  });
  assert.equal(missingHeaderRes.status, 400);

  const honeypotRes = await fetch(`${baseUrl}/api/booking-requests/authorize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
    body: JSON.stringify({ website: 'http://spam.example', elapsedMs: 5000, contact: '@bot', slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'] }),
  });
  assert.equal(honeypotRes.status, 400);

  const firstAuthRes = await fetch(`${baseUrl}/api/booking-requests/authorize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
    body: JSON.stringify({ website: '', elapsedMs: 4200, contact: '@sarah', slots: ['Fri, Jan 15, 2027 · 9:00 AM – 12:00 PM ET'] }),
  });
  assert.equal(firstAuthRes.status, 200);
  const setCookie = firstAuthRes.headers.get('set-cookie') || '';
  assert.match(setCookie, /blondie_br_session=/);
  assert.match(setCookie, /HttpOnly/i);
  const cookiePair = setCookie.split(';')[0];

  // Repeat submission with the signed HttpOnly session cookie is rate-limited (429)
  const repeatAuthRes = await fetch(`${baseUrl}/api/booking-requests/authorize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'fetch',
      Cookie: cookiePair,
    },
    body: JSON.stringify({ website: '', elapsedMs: 5000, contact: '@sarah', slots: ['Sat, Jan 16, 2027 · 10:00 AM – 1:00 PM ET'] }),
  });
  assert.equal(repeatAuthRes.status, 429);
  assert.ok(Number(repeatAuthRes.headers.get('retry-after')) > 0);

  const statusAfter = await fetch(`${baseUrl}/api/booking-requests/status`, {
    headers: { Cookie: cookiePair },
  });
  const statusAfterJson = (await statusAfter.json()) as { allowed: boolean; reason: string };
  assert.equal(statusAfterJson.allowed, false);
  assert.equal(statusAfterJson.reason, 'session_cooldown');
});
