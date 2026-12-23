'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

let dir;
let server;
let base;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plants-api-'));
  server = createApp({ dataDir: dir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

async function call(method, url, body, type = 'application/json') {
  const response = await fetch(`${base}${url}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': type },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test('plant, order and rating flow over HTTP', async () => {
  assert.equal((await call('GET', '/health')).status, 200);
  const created = await call('POST', '/plants', {
    name: 'Monstera',
    category: 'Indoor',
    priceCents: 2599,
    stockQuantity: 3,
  });
  assert.equal(created.status, 201);
  const { plantId } = created.body;

  assert.equal((await call('GET', '/plants?name=MONS')).body.page.total, 1);
  assert.equal((await call('POST', '/orders', { plantId, quantity: 2 })).status, 201);
  assert.equal((await call('POST', '/orders', { plantId, quantity: 2 })).status, 409);
  assert.equal((await call('GET', `/plants/${plantId}`)).body.stockQuantity, 1);
  assert.equal((await call('GET', '/orders/ORD-0001')).body.totalPriceCents, 5198);
  assert.equal((await call('POST', `/plants/${plantId}/ratings`, { rating: 4 })).status, 201);
  assert.equal((await call('GET', `/plants/${plantId}/ratings/summary`)).body.average, 4);
});

test('returns the standard error model', async () => {
  const cases = [
    [await call('POST', '/plants', '{bad'), 400, 'VALIDATION_ERROR'],
    [await call('POST', '/plants', '{}', 'text/plain'), 415, 'UNSUPPORTED_MEDIA_TYPE'],
    [await call('POST', '/plants', `"${'x'.repeat(70000)}"`), 413, 'PAYLOAD_TOO_LARGE'],
    [await call('GET', '/orders/ORD-9999'), 404, 'NOT_FOUND'],
    [await call('GET', '/nope'), 404, 'NOT_FOUND'],
  ];
  for (const [response, status, code] of cases) {
    assert.equal(response.status, status);
    assert.equal(response.body.error.code, code);
  }
});
