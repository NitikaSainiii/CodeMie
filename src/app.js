const http = require('node:http');
const { ApiError } = require('./errors');
const { invalid } = require('./validation');

const MAX_BODY_BYTES = 64 * 1024;

async function readJson(req) {
  // Requiring this type also blocks cross-site "simple" requests from a browser.
  const type = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') {
    throw invalid([{ field: 'Content-Type', reason: 'must be application/json' }]);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  if (size > MAX_BODY_BYTES) throw invalid([{ field: 'body', reason: 'is too large' }]);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw invalid([{ field: 'body', reason: 'must be valid JSON' }]);
  }
}

function send(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function createApp(service, logError = console.error) {
  return http.createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || req.url !== '/api/orders') {
        throw new ApiError(404, 'NOT_FOUND', 'Route not found');
      }
      send(res, 201, service.confirmOrder(await readJson(req)));
    } catch (error) {
      if (error instanceof ApiError) {
        const { status, code, message, details } = error;
        send(res, status, { error: { code, message, details } });
      } else {
        logError(error);
        send(res, 500, {
          error: { code: 'INTERNAL_ERROR', message: 'Unable to confirm order due to an internal error', details: [] },
        });
      }
    }
  });
}

module.exports = { createApp };
