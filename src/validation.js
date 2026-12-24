const { ApiError } = require('./errors');

const MAX_QUANTITY = 100000;
const MAX_ID_LENGTH = 64;

const invalid = (details) => new ApiError(400, 'VALIDATION_ERROR', 'Invalid request', details);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function parseOrder(body) {
  if (!isObject(body)) throw invalid([{ field: 'body', reason: 'must be a JSON object' }]);
  if (!Array.isArray(body.lines) || body.lines.length === 0) {
    throw invalid([{ field: 'lines', reason: 'must be a non-empty array' }]);
  }

  const details = [];
  const seen = new Set();
  const lines = body.lines.map((line, i) => {
    if (!isObject(line)) {
      details.push({ field: `lines[${i}]`, reason: 'must be an object' });
      return null;
    }
    const { plantId, quantity } = line;
    if (typeof plantId !== 'string' || plantId.length === 0 || plantId.length > MAX_ID_LENGTH) {
      details.push({ field: `lines[${i}].plantId`, reason: `must be a string of 1 to ${MAX_ID_LENGTH} characters` });
    } else if (seen.has(plantId)) {
      details.push({ field: `lines[${i}].plantId`, reason: `duplicate plantId '${plantId}' not allowed` });
    } else {
      seen.add(plantId);
    }
    if (!Number.isInteger(quantity)) {
      details.push({ field: `lines[${i}].quantity`, reason: 'must be an integer' });
    } else if (quantity < 1 || quantity > MAX_QUANTITY) {
      details.push({ field: `lines[${i}].quantity`, reason: `must be between 1 and ${MAX_QUANTITY}` });
    }
    return { plantId, quantity };
  });

  if (details.length > 0) throw invalid(details);
  return lines;
}

module.exports = { parseOrder, invalid, MAX_QUANTITY };
