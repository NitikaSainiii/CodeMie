'use strict';

const fs = require('node:fs');
const path = require('node:path');

const emptyDb = () => ({ plants: [], orders: [], nextOrderNumber: 1 });

function writeAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, content, 'utf8');
  fs.renameSync(temp, file);
}

// All calls are synchronous, so one server process never interleaves two transactions.
function createStore(dataDir) {
  const dbFile = path.join(dataDir, 'db.json');
  const receiptsDir = path.join(dataDir, 'receipts');

  return {
    read() {
      try {
        return JSON.parse(fs.readFileSync(dbFile, 'utf8'));
      } catch (error) {
        if (error.code === 'ENOENT') return emptyDb();
        throw error;
      }
    },
    write(db) {
      writeAtomic(dbFile, JSON.stringify(db, null, 2));
    },
    writeReceipt(orderId, markdown) {
      writeAtomic(path.join(receiptsDir, `${orderId}.md`), markdown);
    },
    removeReceipt(orderId) {
      fs.rmSync(path.join(receiptsDir, `${orderId}.md`), { force: true });
    },
  };
}

module.exports = { createStore };
