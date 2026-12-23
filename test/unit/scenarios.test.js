'use strict';

// Unit tests for the approved scenarios in docs/LEAF-001/test-cases.md.
const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createService } = require('../../src/service');
const { createStore } = require('../../src/store');

describe('EPMCDMETST-82106 scenarios', () => {
  let dir;
  let service;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plants-unit-'));
    service = createService(createStore(dir));
  });

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const add = (overrides) =>
    service.addPlant({ name: 'Aloe Vera', category: 'Succulent', priceCents: 1299, stockQuantity: 10, ...overrides });
  const receipts = () => {
    const folder = path.join(dir, 'receipts');
    return fs.existsSync(folder) ? fs.readdirSync(folder) : [];
  };
  const names = (query) => service.searchPlants(query).items.map((plant) => plant.name);
  const code = (expected) => (error) => error.code === expected;

  test('S1 add a plant successfully', () => {
    const plant = add({ description: 'Easy care' });
    assert.match(plant.plantId, /^pl_/);
    assert.equal(plant.description, 'Easy care');
    assert.equal(plant.priceCents, 1299);
    assert.equal(plant.stockQuantity, 10);
  });

  for (const [label, overrides] of [
    ['empty name', { name: '' }],
    ['empty category', { category: '' }],
    ['negative price', { priceCents: -1 }],
    ['negative stock', { stockQuantity: -5 }],
    ['price as text', { priceCents: '1299' }],
  ]) {
    test(`S2 reject invalid plant: ${label}`, () => {
      assert.throws(() => add(overrides), code('VALIDATION_ERROR'));
      assert.equal(service.searchPlants().page.total, 0);
    });
  }

  test('S2 reject an empty payload', () => {
    assert.throws(() => service.addPlant({}), code('VALIDATION_ERROR'));
  });

  test('S3 prevent duplicate names regardless of case', () => {
    add({ name: 'Rose' });
    assert.throws(() => add({ name: 'rOsE' }), code('CONFLICT'));
  });

  test('S4 missing description shows "Not Found"', () => {
    assert.equal(service.getPlant(add().plantId).description, 'Not Found');
  });

  test('S5 search by partial name ignoring case', () => {
    for (const name of ['Snake Plant', 'Spider Plant', 'Rose']) add({ name });
    assert.deepEqual(names({ name: 'plaNT' }), ['Snake Plant', 'Spider Plant']);
  });

  test('S6 search by partial category ignoring case', () => {
    add({ name: 'Basil', category: 'Herb' });
    add({ name: 'Mint', category: 'HERBS' });
    add({ name: 'Cactus', category: 'Desert' });
    assert.deepEqual(names({ category: 'herb' }), ['Basil', 'Mint']);
  });

  test('S7 a successful order reduces stock', () => {
    const { plantId } = add({ stockQuantity: 5 });
    assert.equal(service.createOrder({ plantId, quantity: 2 }).orderId, 'ORD-0001');
    assert.equal(service.getPlant(plantId).stockQuantity, 3);
  });

  test('S8 insufficient stock changes nothing', () => {
    const { plantId } = add({ stockQuantity: 1 });
    assert.throws(() => service.createOrder({ plantId, quantity: 2 }), code('INSUFFICIENT_STOCK'));
    assert.equal(service.getPlant(plantId).stockQuantity, 1);
    assert.deepEqual(receipts(), []);
  });

  for (const [label, quantity] of [['missing', undefined], ['zero', 0], ['negative', -1], ['text', '2']]) {
    test(`S9 invalid order quantity (${label}) changes nothing`, () => {
      const { plantId } = add({ stockQuantity: 5 });
      assert.throws(() => service.createOrder({ plantId, quantity }), code('VALIDATION_ERROR'));
      assert.equal(service.getPlant(plantId).stockQuantity, 5);
      assert.deepEqual(receipts(), []);
    });
  }

  test('S10 unknown plant creates no receipt', () => {
    assert.throws(() => service.createOrder({ plantId: 'unknown', quantity: 1 }), code('NOT_FOUND'));
    assert.deepEqual(receipts(), []);
  });

  test('S11 a successful order writes a receipt with its details', () => {
    const { plantId } = add();
    const { orderId } = service.createOrder({ plantId, quantity: 2 });
    assert.deepEqual(receipts(), [`${orderId}.md`]);
    const receipt = fs.readFileSync(path.join(dir, 'receipts', `${orderId}.md`), 'utf8');
    for (const expected of [orderId, 'Aloe Vera', 'Quantity: 2', 'Unit Price: 1299 cents', 'Total: 2598 cents']) {
      assert.ok(receipt.includes(expected), expected);
    }
  });

  test('S12 "No ratings yet", then the average', () => {
    const { plantId } = add();
    assert.deepEqual(service.getRatingSummary(plantId), {
      plantId,
      average: null,
      count: 0,
      display: 'No ratings yet',
    });
    service.addRating(plantId, { rating: 5 });
    service.addRating(plantId, { rating: 3 });
    const summary = service.getRatingSummary(plantId);
    assert.equal(summary.average, 4);
    assert.equal(summary.count, 2);
  });
});
