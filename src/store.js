const fs = require('node:fs');
const path = require('node:path');

function writeAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, content);
  fs.renameSync(temp, file);
}

function createStore(dataDir, seedFile) {
  const dbFile = path.join(dataDir, 'db.json');
  const receiptFile = (orderId) => path.join(dataDir, 'receipts', `${orderId}.md`);
  const save = (db) => writeAtomic(dbFile, JSON.stringify(db, null, 2));

  if (!fs.existsSync(dbFile)) {
    save({ nextOrderNumber: 1, plants: JSON.parse(fs.readFileSync(seedFile, 'utf8')) });
  }

  return {
    load: () => JSON.parse(fs.readFileSync(dbFile, 'utf8')),
    save,
    writeReceipt: (orderId, content) => writeAtomic(receiptFile(orderId), content),
    removeReceipt: (orderId) => fs.rmSync(receiptFile(orderId), { force: true }),
  };
}

module.exports = { createStore };
