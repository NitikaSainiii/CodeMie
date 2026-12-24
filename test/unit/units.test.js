const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseOrder, MAX_QUANTITY } = require('../../src/validation');
const { renderReceipt } = require('../../src/receipt');
const { createStore } = require('../../src/store');
const { createOrderService } = require('../../src/service');

const one = (quantity, plantId = 'P001') => ({ lines: [{ plantId, quantity }] });
const isStatus = (status) => (error) => error.status === status;

function makeStore(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unit-'));
  const seed = path.join(dir, 'seed.json');
  fs.writeFileSync(seed, JSON.stringify([
    { id: 'P001', name: 'Snake Plant', stockQuantity: 10 },
    { id: 'P002', name: 'Pothos', stockQuantity: 2 },
  ]));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, seed, store: createStore(dir, seed) };
}

const stock = (store) => store.load().plants.map((p) => p.stockQuantity);

test('parseOrder accepts the quantity boundaries', () => {
  for (const quantity of [1, MAX_QUANTITY]) {
    assert.deepEqual(parseOrder(one(quantity)), [{ plantId: 'P001', quantity }]);
  }
});

test('parseOrder rejects bad quantities', () => {
  for (const quantity of [0, -1, 1.5, '3', null, undefined, NaN, MAX_QUANTITY + 1]) {
    assert.throws(() => parseOrder(one(quantity)), isStatus(400), String(quantity));
  }
});

test('parseOrder rejects bad plant ids', () => {
  for (const plantId of ['', 'x'.repeat(65), 5, null]) {
    assert.throws(() => parseOrder(one(1, plantId)), isStatus(400), String(plantId));
  }
});

test('parseOrder rejects bad shapes', () => {
  for (const body of [null, [], 'x', {}, { lines: [] }, { lines: {} }, { lines: [null] }]) {
    assert.throws(() => parseOrder(body), isStatus(400), JSON.stringify(body));
  }
});

test('parseOrder reports a duplicate plantId line', () => {
  const body = { lines: [{ plantId: 'P001', quantity: 1 }, { plantId: 'P001', quantity: 1 }] };
  assert.throws(() => parseOrder(body), (e) => e.details[0].field === 'lines[1].plantId');
});

test('renderReceipt lists the order and keeps each field on one line', () => {
  const text = renderReceipt({
    orderId: 'ORD-0007',
    createdAt: '2026-12-24T00:00:00.000Z',
    lines: [{ plantId: 'P001', plantName: 'Snake\nPlant', quantity: 3 }],
  });
  assert.match(text, /^# Receipt ORD-0007\nTimestamp: 2026-12-24T00:00:00.000Z/);
  assert.match(text, /- P001 — Snake Plant — Qty: 3\n/);
});

test('service numbers orders sequentially and reduces stock per line', (t) => {
  const { store } = makeStore(t);
  const service = createOrderService(store, () => new Date('2026-12-24T00:00:00Z'));
  const first = service.confirmOrder({ lines: [{ plantId: 'P001', quantity: 3 }, { plantId: 'P002', quantity: 2 }] });
  const second = service.confirmOrder(one(1));
  assert.deepEqual([first.orderId, second.orderId], ['ORD-0001', 'ORD-0002']);
  assert.equal(first.createdAt, '2026-12-24T00:00:00.000Z');
  assert.deepEqual(stock(store), [6, 0]);
});

test('service rejects the whole order when one line is short', (t) => {
  const { dir, store } = makeStore(t);
  const service = createOrderService(store);
  const body = { lines: [{ plantId: 'P001', quantity: 1 }, { plantId: 'P002', quantity: 3 }] };
  assert.throws(() => service.confirmOrder(body), isStatus(409));
  assert.deepEqual(stock(store), [10, 2]);
  assert.equal(fs.existsSync(path.join(dir, 'receipts')), false);
});

test('service rejects an unknown plant', (t) => {
  const { store } = makeStore(t);
  assert.throws(() => createOrderService(store).confirmOrder(one(1, 'P999')), isStatus(404));
  assert.deepEqual(stock(store), [10, 2]);
});

test('store keeps stock across restarts and does not reseed', (t) => {
  const { dir, seed, store } = makeStore(t);
  createOrderService(store).confirmOrder(one(4));
  assert.deepEqual(stock(createStore(dir, seed)), [6, 2]);
});
