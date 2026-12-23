'use strict';

// Functional tests for the approved scenarios: real HTTP against a fresh server and data store per test.
const base = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

const { expect } = base;

const test = base.test.extend({
  shop: async ({ playwright }, use) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plants-e2e-'));
    const server = createApp({ dataDir: dir });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const api = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${server.address().port}` });

    const addPlant = async (overrides) => {
      const response = await api.post('/api/plants', {
        data: { name: 'Aloe Vera', category: 'Succulent', priceCents: 1299, stockQuantity: 10, ...overrides },
      });
      expect(response.status()).toBe(201);
      return response.json();
    };
    const stockOf = async (plantId) => (await (await api.get(`/api/plants/${plantId}`)).json()).stockQuantity;
    const search = async (params) => {
      const response = await api.get('/api/plants', { params });
      expect(response.status()).toBe(200);
      return (await response.json()).items.map((plant) => plant.name);
    };
    const receipts = () => {
      const folder = path.join(dir, 'receipts');
      return fs.existsSync(folder) ? fs.readdirSync(folder) : [];
    };

    await use({ api, dir, addPlant, stockOf, search, receipts });

    await api.dispose();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  },
});

async function expectError(response, status, code) {
  expect(response.status()).toBe(status);
  expect((await response.json()).error.code).toBe(code);
}

test('S1 add a plant successfully', async ({ shop }) => {
  const plant = await shop.addPlant({ description: 'Easy care' });
  expect(plant).toMatchObject({ name: 'Aloe Vera', priceCents: 1299, stockQuantity: 10, description: 'Easy care' });
  expect(plant.plantId).toMatch(/^pl_/);
});

test('S2 reject invalid plant payloads', async ({ shop }) => {
  const valid = { name: 'Aloe', category: 'Succulent', priceCents: 1299, stockQuantity: 10 };
  const payloads = [
    {},
    { ...valid, name: '' },
    { ...valid, category: '' },
    { ...valid, priceCents: -1 },
    { ...valid, stockQuantity: -5 },
    { ...valid, priceCents: '1299' },
  ];
  for (const data of payloads) {
    await expectError(await shop.api.post('/api/plants', { data }), 400, 'VALIDATION_ERROR');
  }
  expect(await shop.search({})).toEqual([]);
});

test('S3 prevent duplicate names regardless of case', async ({ shop }) => {
  await shop.addPlant({ name: 'Rose' });
  const response = await shop.api.post('/api/plants', {
    data: { name: 'rOsE', category: 'Outdoor', priceCents: 1, stockQuantity: 1 },
  });
  await expectError(response, 409, 'CONFLICT');
});

test('S4 missing description shows "Not Found"', async ({ shop }) => {
  const { plantId } = await shop.addPlant();
  const response = await shop.api.get(`/api/plants/${plantId}`);
  expect(response.status()).toBe(200);
  expect((await response.json()).description).toBe('Not Found');
});

test('S5 search by partial name ignoring case', async ({ shop }) => {
  for (const name of ['Snake Plant', 'Spider Plant', 'Rose']) await shop.addPlant({ name });
  expect(await shop.search({ name: 'plaNT' })).toEqual(['Snake Plant', 'Spider Plant']);
});

test('S6 search by partial category ignoring case', async ({ shop }) => {
  await shop.addPlant({ name: 'Basil', category: 'Herb' });
  await shop.addPlant({ name: 'Mint', category: 'HERBS' });
  await shop.addPlant({ name: 'Cactus', category: 'Desert' });
  expect(await shop.search({ category: 'herb' })).toEqual(['Basil', 'Mint']);
});

test('S7 a successful order reduces stock', async ({ shop }) => {
  const { plantId } = await shop.addPlant({ stockQuantity: 5 });
  const response = await shop.api.post('/api/orders', { data: { plantId, quantity: 2 } });
  expect(response.status()).toBe(201);
  expect((await response.json()).orderId).toBe('ORD-0001');
  expect(await shop.stockOf(plantId)).toBe(3);
});

test('S8 insufficient stock changes nothing', async ({ shop }) => {
  const { plantId } = await shop.addPlant({ stockQuantity: 1 });
  const response = await shop.api.post('/api/orders', { data: { plantId, quantity: 2 } });
  await expectError(response, 409, 'INSUFFICIENT_STOCK');
  expect(await shop.stockOf(plantId)).toBe(1);
  expect(shop.receipts()).toEqual([]);
});

test('S9 invalid orders change nothing', async ({ shop }) => {
  const { plantId } = await shop.addPlant({ stockQuantity: 5 });
  for (const data of [{}, { plantId, quantity: 0 }, { plantId, quantity: -1 }, { plantId, quantity: '2' }]) {
    await expectError(await shop.api.post('/api/orders', { data }), 400, 'VALIDATION_ERROR');
  }
  expect(await shop.stockOf(plantId)).toBe(5);
  expect(shop.receipts()).toEqual([]);
});

test('S10 unknown plant creates no receipt', async ({ shop }) => {
  const response = await shop.api.post('/api/orders', { data: { plantId: 'unknown', quantity: 1 } });
  await expectError(response, 404, 'NOT_FOUND');
  expect(shop.receipts()).toEqual([]);
});

test('S11 a successful order writes a receipt with its details', async ({ shop }) => {
  const { plantId } = await shop.addPlant();
  const response = await shop.api.post('/api/orders', { data: { plantId, quantity: 2 } });
  expect(response.status()).toBe(201);
  const { orderId } = await response.json();
  expect(shop.receipts()).toEqual([`${orderId}.md`]);
  const receipt = fs.readFileSync(path.join(shop.dir, 'receipts', `${orderId}.md`), 'utf8');
  for (const expected of [orderId, 'Aloe Vera', 'Quantity: 2', 'Unit Price: 1299 cents', 'Total: 2598 cents']) {
    expect(receipt).toContain(expected);
  }
});

test('S12 "No ratings yet", then the average', async ({ shop }) => {
  const { plantId } = await shop.addPlant();
  const summary = async () => (await shop.api.get(`/api/plants/${plantId}/ratings/summary`)).json();
  expect(await summary()).toMatchObject({ average: null, count: 0, display: 'No ratings yet' });
  for (const rating of [5, 3]) {
    const response = await shop.api.post(`/api/plants/${plantId}/ratings`, { data: { rating } });
    expect(response.status()).toBe(201);
  }
  expect(await summary()).toMatchObject({ average: 4, count: 2 });
});
