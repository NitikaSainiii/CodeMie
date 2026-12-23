'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createService } = require('../src/service');
const { createStore } = require('../src/store');

let dir;
let store;
let service;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plants-'));
  store = createStore(dir);
  service = createService(store);
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const fern = { name: 'Boston Fern', category: 'Indoor', priceCents: 1500, stockQuantity: 5 };
const receipt = (orderId) => path.join(dir, 'receipts', `${orderId}.md`);
const code = (expected) => (error) => error.code === expected;

test('adds a plant and shows "Not Found" and "No ratings yet" for missing values', () => {
  const plant = service.addPlant(fern);
  assert.equal(plant.description, 'Not Found');
  assert.deepEqual(plant.ratingSummary, { average: null, count: 0, display: 'No ratings yet' });
});

test('rejects a duplicate name regardless of case and spacing', () => {
  service.addPlant(fern);
  assert.throws(() => service.addPlant({ ...fern, name: '  BOSTON fern ' }), code('CONFLICT'));
  assert.equal(service.searchPlants().page.total, 1);
});

test('rejects invalid plant fields', () => {
  for (const bad of [
    { name: '' },
    { name: 'Two\nLines' },
    { category: undefined },
    { priceCents: -1 },
    { priceCents: 10.5 },
    { stockQuantity: '5' },
    { description: 7 },
  ]) {
    assert.throws(() => service.addPlant({ ...fern, ...bad }), code('VALIDATION_ERROR'), JSON.stringify(bad));
  }
  assert.throws(() => service.addPlant(null), code('VALIDATION_ERROR'));
});

test('searches by name or category, case-insensitively, with paging', () => {
  service.addPlant(fern);
  service.addPlant({ ...fern, name: 'Aloe Vera', category: 'Succulent' });
  assert.equal(service.searchPlants({ name: 'fern' }).items[0].name, 'Boston Fern');
  assert.equal(service.searchPlants({ category: 'SUCC' }).items[0].name, 'Aloe Vera');
  assert.equal(service.searchPlants({ name: 'cactus' }).page.total, 0);
  assert.equal(service.searchPlants({ limit: '1', offset: '1' }).items[0].name, 'Aloe Vera');
  assert.throws(() => service.searchPlants({ limit: '0' }), code('VALIDATION_ERROR'));
});

test('a successful order reduces stock, numbers sequentially and writes a receipt', () => {
  const { plantId } = service.addPlant(fern);
  const first = service.createOrder({ plantId, quantity: 2 });
  const second = service.createOrder({ plantId, quantity: 3 });
  assert.deepEqual([first.orderId, second.orderId], ['ORD-0001', 'ORD-0002']);
  assert.equal(first.totalPriceCents, 3000);
  assert.equal(service.getPlant(plantId).stockQuantity, 0);
  assert.match(fs.readFileSync(receipt('ORD-0001'), 'utf8'), /Boston Fern[\s\S]*Total: 3000 cents/);
  assert.deepEqual(createService(createStore(dir)).getOrder('ORD-0002'), second);
});

test('an invalid order changes no stock and writes no receipt', () => {
  const { plantId } = service.addPlant(fern);
  assert.throws(() => service.createOrder({ plantId, quantity: 6 }), code('INSUFFICIENT_STOCK'));
  assert.throws(() => service.createOrder({ plantId, quantity: 0 }), code('VALIDATION_ERROR'));
  assert.throws(() => service.createOrder({ plantId: 'missing', quantity: 1 }), code('NOT_FOUND'));
  assert.equal(service.getPlant(plantId).stockQuantity, 5);
  assert.equal(fs.existsSync(receipt('ORD-0001')), false);
  assert.throws(() => service.getOrder('ORD-0001'), code('NOT_FOUND'));
});

test('a failed database write leaves no receipt and no stock change', () => {
  const { plantId } = service.addPlant(fern);
  const broken = createService({
    ...store,
    write() {
      throw new Error('disk full');
    },
  });
  assert.throws(() => broken.createOrder({ plantId, quantity: 1 }), /disk full/);
  assert.equal(fs.existsSync(receipt('ORD-0001')), false);
  assert.equal(service.getPlant(plantId).stockQuantity, 5);
});

test('a failed receipt write leaves no order and no stock change', () => {
  const { plantId } = service.addPlant(fern);
  const broken = createService({
    ...store,
    writeReceipt() {
      throw new Error('permission denied');
    },
  });
  assert.throws(() => broken.createOrder({ plantId, quantity: 1 }), /permission denied/);
  assert.equal(service.getPlant(plantId).stockQuantity, 5);
  assert.throws(() => service.getOrder('ORD-0001'), code('NOT_FOUND'));
});

test('averages ratings from 1 to 5 and rejects others', () => {
  const { plantId } = service.addPlant(fern);
  for (const rating of [5, 4, 4]) service.addRating(plantId, { rating });
  assert.deepEqual(service.getRatingSummary(plantId), { plantId, average: 4.33, count: 3, display: '4.33' });
  for (const rating of [0, 6, 2.5, '3']) {
    assert.throws(() => service.addRating(plantId, { rating }), code('VALIDATION_ERROR'));
  }
  assert.throws(() => service.addRating('missing', { rating: 3 }), code('NOT_FOUND'));
});
