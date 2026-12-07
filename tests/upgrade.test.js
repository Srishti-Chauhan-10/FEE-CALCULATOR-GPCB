import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../server.js';

async function withServer(fn) {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('Admin dashboard HTML is served at /admin', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/admin`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /GPCB Administration Dashboard/);
  });
});

test('Auth me endpoint reports status without crashing when DB is unconfigured', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.authenticated, false);
  });
});

test('Private admin endpoints reject unauthenticated or unconfigured requests', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/admin/applications`);
    assert.ok(res.status === 401 || res.status === 503);
  });
});
