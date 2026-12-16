import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from './server.js';

test('Express static server serves site assets and protects project root', async (t) => {
  const app = createApp();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  t.after(() => {
    server.close();
  });

  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const homeRes = await fetch(`${baseUrl}/`);
  assert.equal(homeRes.status, 200);
  const html = await homeRes.text();
  assert.match(html, /The Blondie Nails/);
  assert.match(html, /Builder Gel French Tips/);
  assert.match(html, /Estimate Similar \(\$50\)/);
  assert.doesNotMatch(html, /Classic Sheer French Tips/);
  assert.match(html, /Blush Pink Chrome Set/);
  assert.match(html, /Estimate Similar \(\$35\)/);
  assert.doesNotMatch(html, /Pearl Glazed Velvet Shimmer/);
  assert.match(html, /Free Removal/);
  assert.match(html, /Foreign or Our Set/);
  assert.match(html, /id="removal-options"/);
  assert.match(html, /removal-foreign.*originalPrice:\s*15/);
  assert.match(html, /id="snowfall-canvas"/);
  assert.match(html, /bg-tree-600/);
  assert.match(html, /class="liquid-nav/);
  assert.match(html, /198 Exchange St, Malden, MA 02148, United States/);
  assert.match(html, /Gateway Garage \(0\.2 mile away\)/);
  assert.match(html, /mapsQuery:\s*'Gateway Garage Malden'/);
  assert.doesNotMatch(html, /triggerWaterDrop/);
  assert.doesNotMatch(html, /backdrop-blur-/);
  assert.match(html, /visibilitychange/);
  assert.match(html, /ctx\.drawImage\(sprite/);

  const cssRes = await fetch(`${baseUrl}/apple-glass.css`);
  assert.equal(cssRes.status, 200);
  const css = await cssRes.text();
  assert.match(css, /\.liquid-nav/);
  assert.match(css, /backdrop-filter:\s*blur/);
  assert.doesNotMatch(css, /mask-composite:\s*xor/);
  assert.doesNotMatch(css, /background-attachment:\s*fixed/);

  const iconRes = await fetch(`${baseUrl}/favicon.ico`);
  assert.equal(iconRes.status, 200);

  for (const asset of [
    '/assets/apple-touch-icon.png',
    '/assets/hero-studio-desk.jpg',
    '/assets/hero-studio-gels.jpg',
    '/assets/aistudio/AF4A8A19-5BAD-409A-ADF6-56DD9A6380FA_9476c56d.jpeg',
    '/assets/aistudio/81F7E1A8-6DB7-4383-8F64-96CBDE33EA43_07bc7d74.jpeg',
  ]) {
    const res = await fetch(`${baseUrl}${asset}`);
    assert.equal(res.status, 200, `Expected 200 for ${asset}`);
  }

  for (const blocked of ['/package.json', '/server.js', '/.env.example']) {
    const res = await fetch(`${baseUrl}${blocked}`);
    assert.equal(res.status, 404, `Expected 404 for ${blocked}`);
  }
});
