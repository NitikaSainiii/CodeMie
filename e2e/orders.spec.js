const { test: base, expect } = require('@playwright/test');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Each test gets a fresh server, seeded from seed/plants.json.
const test = base.extend({
  app: async ({ request }, use, testInfo) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-'));
    const port = 3100 + testInfo.parallelIndex;
    const server = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
      env: { ...process.env, DATA_DIR: dataDir, PORT: String(port) },
    });
    const exited = new Promise((resolve) => server.once('exit', resolve));
    await new Promise((resolve, reject) => {
      server.stdout.once('data', resolve);
      server.once('exit', (code) => reject(new Error(`server exited with ${code}`)));
    });
    const receipts = path.join(dataDir, 'receipts');

    await use({
      order: (lines) => request.post(`http://127.0.0.1:${port}/api/orders`, { data: { lines } }),
      receipts: () => (fs.existsSync(receipts) ? fs.readdirSync(receipts) : []),
      receipt: (receiptPath) => fs.readFileSync(path.join(receipts, path.basename(receiptPath)), 'utf8'),
    });

    server.kill();
    await exited;
    fs.rmSync(dataDir, { recursive: true, force: true });
  },
});

const line = (plantId, quantity) => ({ plantId, quantity });

async function expectRejected(app, lines, status, code) {
  const res = await app.order(lines);
  expect(res.status()).toBe(status);
  expect((await res.json()).error.code).toBe(code);
  expect(app.receipts()).toEqual([]);
}

test('SC-1 successful order reduces stock and stores a receipt', async ({ app }) => {
  const res = await app.order([line('P001', 3)]);
  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(body.orderId).toMatch(/^ORD-\d{4}$/);
  expect(body.lines).toEqual([{ plantId: 'P001', plantName: 'Snake Plant', quantity: 3 }]);
  expect(body.receiptPath).toBe(`data/receipts/${body.orderId}.md`);
  const receipt = app.receipt(body.receiptPath);
  for (const text of ['# Receipt', 'P001', 'Snake Plant', 'Qty: 3']) expect(receipt).toContain(text);
  expect((await app.order([line('P001', 8)])).status()).toBe(409);
  expect((await app.order([line('P001', 7)])).status()).toBe(201);
});

test('SC-2 order exceeding stock changes nothing', async ({ app }) => {
  await expectRejected(app, [line('P002', 3)], 409, 'INSUFFICIENT_STOCK');
  expect((await app.order([line('P002', 2)])).status()).toBe(201);
});

test('SC-3 minimum quantity of 1 is accepted', async ({ app }) => {
  const res = await app.order([line('P002', 1)]);
  expect(res.status()).toBe(201);
  expect(app.receipt((await res.json()).receiptPath)).toContain('Qty: 1');
  expect((await app.order([line('P002', 2)])).status()).toBe(409);
});

test('SC-4 quantity of 100000 is rejected by stock', async ({ app }) => {
  await expectRejected(app, [line('P001', 100000)], 409, 'INSUFFICIENT_STOCK');
});

test('SC-5 decimal quantity is rejected', async ({ app }) => {
  await expectRejected(app, [line('P001', 1.5)], 400, 'VALIDATION_ERROR');
});

test('SC-6 quantity of 0 is rejected', async ({ app }) => {
  await expectRejected(app, [line('P001', 0)], 400, 'VALIDATION_ERROR');
});

test('SC-7 duplicate plantId lines are rejected atomically', async ({ app }) => {
  await expectRejected(app, [line('P001', 1), line('P001', 1)], 400, 'VALIDATION_ERROR');
  expect((await app.order([line('P001', 10)])).status()).toBe(201);
});

test('SC-8 unknown plantId changes nothing', async ({ app }) => {
  await expectRejected(app, [line('P999', 1)], 404, 'PLANT_NOT_FOUND');
  expect((await app.order([line('P001', 10)])).status()).toBe(201);
});

test('SC-9 an empty order is rejected', async ({ app }) => {
  await expectRejected(app, [], 400, 'VALIDATION_ERROR');
});
