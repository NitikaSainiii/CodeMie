const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { createStore } = require('../src/store');
const { createOrderService } = require('../src/service');

async function setup(t, stockQuantity, { failOn } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orders-'));
  const seed = path.join(dir, 'seed.json');
  fs.writeFileSync(seed, JSON.stringify([{ id: 'P001', name: 'Snake Plant', stockQuantity }]));
  const store = createStore(dir, seed);
  if (failOn) store[failOn] = () => { throw new Error('disk full'); };
  const server = createApp(createOrderService(store), () => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  return {
    order: async (body, type = 'application/json') => {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': type },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      });
      return { status: res.status, body: await res.json() };
    },
    stock: () => store.load().plants[0].stockQuantity,
    receipts: () => {
      const folder = path.join(dir, 'receipts');
      return fs.existsSync(folder) ? fs.readdirSync(folder) : [];
    },
    read: (name) => fs.readFileSync(path.join(dir, 'receipts', name), 'utf8'),
  };
}

const lines = (...entries) => ({ lines: entries.map(([plantId, quantity]) => ({ plantId, quantity })) });

test('AC-01: a successful order reduces stock and stores a receipt', async (t) => {
  const app = await setup(t, 10);
  const res = await app.order(lines(['P001', 3]));
  assert.equal(res.status, 201);
  assert.equal(res.body.orderId, 'ORD-0001');
  assert.equal(res.body.receiptPath, 'data/receipts/ORD-0001.md');
  assert.equal(app.stock(), 7);
  assert.deepEqual(app.receipts(), ['ORD-0001.md']);
  assert.match(app.read('ORD-0001.md'), /P001 — Snake Plant — Qty: 3/);
});

test('AC-02: quantity above stock is rejected with no side effects', async (t) => {
  const app = await setup(t, 2);
  const res = await app.order(lines(['P001', 3]));
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'INSUFFICIENT_STOCK');
  assert.equal(app.stock(), 2);
  assert.deepEqual(app.receipts(), []);
});

test('invalid requests are rejected with no side effects', async (t) => {
  const app = await setup(t, 5);
  const cases = [
    [lines(['P001', 0]), 400],
    [lines(['P001', 1.5]), 400],
    [lines(['P001', '1']), 400],
    [lines(['P001', 1], ['P001', 1]), 400],
    [{ lines: [] }, 400],
    ['{not json', 400],
    [lines(['P001', 1], ['P999', 1]), 404],
  ];
  for (const [body, status] of cases) {
    assert.equal((await app.order(body)).status, status, JSON.stringify(body));
  }
  assert.equal((await app.order(lines(['P001', 1]), 'text/plain')).status, 400);
  assert.equal(app.stock(), 5);
  assert.deepEqual(app.receipts(), []);
});

for (const failOn of ['writeReceipt', 'save']) {
  test(`a failed ${failOn} leaves no receipt and no stock change`, async (t) => {
    const app = await setup(t, 10, { failOn });
    const res = await app.order(lines(['P001', 3]));
    assert.equal(res.status, 500);
    assert.equal(res.body.error.code, 'INTERNAL_ERROR');
    assert.equal(app.stock(), 10);
    assert.deepEqual(app.receipts(), []);
  });
}
