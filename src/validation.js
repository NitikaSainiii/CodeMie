'use strict';

const { AppError } = require('./errors');

const CONTROL_CHARS = /[\u0000-\u001f\u007f\u2028\u2029]/;

function fail(details) {
  throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details);
}

function requireObject(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    fail([{ field: 'body', issue: 'must be a JSON object' }]);
  }
}

function text(details, body, field, max) {
  const value = typeof body[field] === 'string' ? body[field].trim() : '';
  if (!value || value.length > max || CONTROL_CHARS.test(value)) {
    details.push({ field, issue: `must be a single-line string of 1 to ${max} characters` });
  }
  return value;
}

function integer(details, body, field, min, max) {
  const value = body[field];
  if (!Number.isInteger(value) || value < min || value > max) {
    details.push({ field, issue: `must be an integer from ${min} to ${max}` });
  }
  return value;
}

function parsePlant(body) {
  requireObject(body);
  const details = [];
  const plant = {
    name: text(details, body, 'name', 120),
    category: text(details, body, 'category', 80),
    priceCents: integer(details, body, 'priceCents', 0, 9999999),
    stockQuantity: integer(details, body, 'stockQuantity', 0, 1000000),
  };
  const { description } = body;
  if (description !== undefined && description !== null) {
    if (typeof description !== 'string' || description.length > 5000) {
      details.push({ field: 'description', issue: 'must be a string of up to 5000 characters' });
    } else if (description.trim()) {
      plant.description = description.trim();
    }
  }
  if (details.length) fail(details);
  return plant;
}

function parseOrder(body) {
  requireObject(body);
  const details = [];
  const plantId = text(details, body, 'plantId', 100);
  const quantity = integer(details, body, 'quantity', 1, 1000000);
  if (details.length) fail(details);
  return { plantId, quantity };
}

function parseRating(body) {
  requireObject(body);
  const details = [];
  const rating = integer(details, body, 'rating', 1, 5);
  if (details.length) fail(details);
  return rating;
}

function parsePage(query) {
  const details = [];
  const read = (field, fallback, min, max) => {
    if (query[field] === undefined) return fallback;
    const value = /^\d+$/.test(query[field]) ? Number(query[field]) : NaN;
    return integer(details, { [field]: value }, field, min, max);
  };
  const limit = read('limit', 50, 1, 200);
  const offset = read('offset', 0, 0, Number.MAX_SAFE_INTEGER);
  if (details.length) fail(details);
  return { limit, offset };
}

module.exports = { parsePlant, parseOrder, parseRating, parsePage };
