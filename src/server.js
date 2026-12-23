'use strict';

const path = require('node:path');
const { createApp } = require('./app');

const port = Number(process.env.PORT ?? 3000);
// There is no authentication, so only listen locally unless HOST says otherwise.
const host = process.env.HOST ?? '127.0.0.1';
const dataDir = process.env.DATA_DIR ?? path.join(__dirname, '..', 'data');

createApp({ dataDir }).listen(port, host, () => {
  console.log(`Plant order service listening on http://${host}:${port}`);
});
