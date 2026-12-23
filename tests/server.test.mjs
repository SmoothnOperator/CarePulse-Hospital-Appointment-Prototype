import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

async function startTestServer(options = {}) {
  const app = createApp(options);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  };
}

test('GET /health and GET /api/health return ok status and no-store caching', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  for (const endpoint of ['/health', '/api/health']) {
    const res = await fetch(`${srv.baseUrl}${endpoint}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(typeof body.uptimeSeconds, 'number');
    assert.ok(body.uptimeSeconds >= 0);
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  }
});

test('GET /api/doctors returns doctor list with rate-limit and no-store headers', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  const res = await fetch(`${srv.baseUrl}/api/doctors`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.ok(Number(res.headers.get('x-ratelimit-limit')) >= 1);
  assert.ok(Number(res.headers.get('x-ratelimit-remaining')) >= 0);
  assert.ok(Number(res.headers.get('x-ratelimit-reset')) > 0);

  const body = await res.json();
  assert.equal(body.success, true);
  assert.ok(Array.isArray(body.data));
  assert.ok(body.data.length > 0);
});

test('POST /api/book handles 201 booking, 400 validation, 404 unknown doctor, and 409 duplicate', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  // 400 validation: invalid phone
  const invalidPhoneRes = await fetch(`${srv.baseUrl}/api/book`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doctorId: 'doc-1',
      slotTime: '10:30 AM',
      patientName: 'Asha',
      patientPhone: '12345'
    })
  });
  assert.equal(invalidPhoneRes.status, 400);
  const invalidPhoneBody = await invalidPhoneRes.json();
  assert.equal(invalidPhoneBody.success, false);

  // 400 validation: missing fields
  const missingRes = await fetch(`${srv.baseUrl}/api/book`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ doctorId: 'doc-1' })
  });
  assert.equal(missingRes.status, 400);

  // 404 unknown doctor
  const unknownDocRes = await fetch(`${srv.baseUrl}/api/book`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      doctorId: 'doc-999',
      slotTime: '10:30 AM',
      patientName: 'Asha',
      patientPhone: '9876543210'
    })
  });
  assert.equal(unknownDocRes.status, 404);
  const unknownDocBody = await unknownDocRes.json();
  assert.equal(unknownDocBody.success, false);

  // 201 valid booking
  const bookPayload = {
    doctorId: 'doc-1',
    slotTime: '10:30 AM',
    patientName: 'Asha Rao',
    patientPhone: '9876543210'
  };
  const createRes = await fetch(`${srv.baseUrl}/api/book`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bookPayload)
  });
  assert.equal(createRes.status, 201);
  const createBody = await createRes.json();
  assert.equal(createBody.success, true);
  assert.match(createBody.data.tokenNumber, /^OPD-[A-D]\d{2}$/);
  assert.equal(createBody.data.doctorId, 'doc-1');

  // 409 duplicate booking
  const dupRes = await fetch(`${srv.baseUrl}/api/book`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bookPayload)
  });
  assert.equal(dupRes.status, 409);
  const dupBody = await dupRes.json();
  assert.equal(dupBody.success, false);
});

test('Unknown /api/* route returns explicit 404 JSON response', async (t) => {
  const srv = await startTestServer();
  t.after(() => srv.close());

  const res = await fetch(`${srv.baseUrl}/api/unknown`);
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.equal(body.success, false);
  assert.match(body.error, /not found/i);
});

test('Cache-Control headers for index.html and hashed dist/assets/*', async (t) => {
  const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), 'carepulse-dist-'));
  fs.mkdirSync(path.join(tmpDist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(tmpDist, 'index.html'), '<!doctype html><html><body>CarePulse</body></html>');
  fs.writeFileSync(path.join(tmpDist, 'assets', 'index-abc123.js'), 'console.log("ok");');

  t.after(() => fs.rmSync(tmpDist, { recursive: true, force: true }));

  const srv = await startTestServer({ distPath: tmpDist });
  t.after(() => srv.close());

  const htmlRes = await fetch(`${srv.baseUrl}/`);
  assert.equal(htmlRes.status, 200);
  assert.equal(htmlRes.headers.get('cache-control'), 'no-cache');

  const assetRes = await fetch(`${srv.baseUrl}/assets/index-abc123.js`);
  assert.equal(assetRes.status, 200);
  assert.equal(assetRes.headers.get('cache-control'), 'public, max-age=31536000, immutable');
});

test('Rate limiter returns 429 with Retry-After and X-RateLimit-* headers when limit exceeded', async (t) => {
  const srv = await startTestServer({ rateLimitMax: 2, rateLimitWindowMs: 60000 });
  t.after(() => srv.close());

  const r1 = await fetch(`${srv.baseUrl}/api/doctors`);
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get('x-ratelimit-limit'), '2');
  assert.equal(r1.headers.get('x-ratelimit-remaining'), '1');

  const r2 = await fetch(`${srv.baseUrl}/api/doctors`);
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get('x-ratelimit-remaining'), '0');

  const r3 = await fetch(`${srv.baseUrl}/api/doctors`);
  assert.equal(r3.status, 429);
  assert.equal(r3.headers.get('x-ratelimit-limit'), '2');
  assert.equal(r3.headers.get('x-ratelimit-remaining'), '0');
  assert.ok(Number(r3.headers.get('retry-after')) >= 1);
  const body = await r3.json();
  assert.equal(body.success, false);
});
