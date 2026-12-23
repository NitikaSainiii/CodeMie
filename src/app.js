'use strict';

const http = require('node:http');
const { AppError } = require('./errors');
const { createService } = require('./service');
const { createStore } = require('./store');

const MAX_BODY_BYTES = 64 * 1024;

async function readJson(req) {
  const type = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    // Keep draining oversized bodies so the client can still read the response.
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body is not valid JSON');
  }
}

function buildRoutes(service) {
  return [
    ['GET', /^\/api\/health$/, () => [200, { status: 'ok' }]],
    ['POST', /^\/api\/plants$/, async ({ req }) => [201, service.addPlant(await readJson(req))]],
    ['GET', /^\/api\/plants$/, ({ query }) => [200, service.searchPlants(query)]],
    ['GET', /^\/api\/plants\/([^/]+)$/, ({ id }) => [200, service.getPlant(id)]],
    ['POST', /^\/api\/plants\/([^/]+)\/ratings$/, async ({ id, req }) => [201, service.addRating(id, await readJson(req))]],
    ['GET', /^\/api\/plants\/([^/]+)\/ratings\/summary$/, ({ id }) => [200, service.getRatingSummary(id)]],
    ['POST', /^\/api\/orders$/, async ({ req }) => [201, service.createOrder(await readJson(req))]],
    ['GET', /^\/api\/orders\/([^/]+)$/, ({ id }) => [200, service.getOrder(id)]],
  ];
}

function createApp({ dataDir, logger = console }) {
  const routes = buildRoutes(createService(createStore(dataDir)));

  async function handle(req) {
    const url = new URL(req.url, 'http://localhost');
    for (const [method, pattern, handler] of routes) {
      const match = req.method === method && pattern.exec(url.pathname);
      if (match) {
        return handler({ req, id: match[1], query: Object.fromEntries(url.searchParams) });
      }
    }
    throw new AppError(404, 'NOT_FOUND', 'Route not found');
  }

  return http.createServer(async (req, res) => {
    let status;
    let payload;
    try {
      [status, payload] = await handle(req);
    } catch (error) {
      const known = error instanceof AppError;
      if (!known) logger.error(error);
      status = known ? error.status : 500;
      payload = {
        error: known
          ? { code: error.code, message: error.message, details: error.details }
          : { code: 'INTERNAL_ERROR', message: 'Unexpected server error' },
      };
    }
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
  });
}

module.exports = { createApp };
