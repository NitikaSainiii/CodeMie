const path = require('node:path');
const { createApp } = require('./app');
const { createStore } = require('./store');
const { createOrderService } = require('./service');

const root = path.join(__dirname, '..');
const dataDir = process.env.DATA_DIR || path.join(root, 'data');
const seedFile = process.env.SEED_FILE || path.join(root, 'seed', 'plants.json');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);

createApp(createOrderService(createStore(dataDir, seedFile))).listen(port, host, () => {
  console.log(`Listening on http://${host}:${port}`);
});
