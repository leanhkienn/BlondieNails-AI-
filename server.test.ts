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

  const cssRes = await fetch(`${baseUrl}/apple-glass.css`);
  assert.equal(cssRes.status, 200);

  const iconRes = await fetch(`${baseUrl}/favicon.ico`);
  assert.equal(iconRes.status, 200);

  for (const asset of [
    '/assets/apple-touch-icon.png',
    '/assets/hero-studio-desk.jpg',
    '/assets/hero-studio-gels.jpg',
  ]) {
    const res = await fetch(`${baseUrl}${asset}`);
    assert.equal(res.status, 200, `Expected 200 for ${asset}`);
  }

  for (const blocked of ['/package.json', '/server.js', '/.env.example']) {
    const res = await fetch(`${baseUrl}${blocked}`);
    assert.equal(res.status, 404, `Expected 404 for ${blocked}`);
  }
});
