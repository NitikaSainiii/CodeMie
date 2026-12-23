'use strict';

const { randomUUID } = require('node:crypto');
const { AppError } = require('./errors');
const { renderReceipt } = require('./receipt');
const { parsePlant, parseOrder, parseRating, parsePage } = require('./validation');

const normalize = (value) => value.normalize('NFC').toLowerCase();

function summarize(ratings) {
  if (!ratings.length) return { average: null, count: 0, display: 'No ratings yet' };
  const total = ratings.reduce((sum, entry) => sum + entry.rating, 0);
  const average = Math.round((total / ratings.length) * 100) / 100;
  return { average, count: ratings.length, display: String(average) };
}

function toPlantResponse({ ratings, description, ...plant }) {
  return { ...plant, description: description ?? 'Not Found', ratingSummary: summarize(ratings) };
}

function findPlant(db, plantId) {
  const plant = db.plants.find((candidate) => candidate.plantId === plantId);
  if (!plant) throw new AppError(404, 'NOT_FOUND', 'Plant not found');
  return plant;
}

function createService(store, now = () => new Date().toISOString()) {
  return {
    addPlant(body) {
      const input = parsePlant(body);
      const db = store.read();
      if (db.plants.some((plant) => normalize(plant.name) === normalize(input.name))) {
        throw new AppError(409, 'CONFLICT', 'A plant with this name already exists');
      }
      const timestamp = now();
      const plant = {
        plantId: `pl_${randomUUID()}`,
        ...input,
        ratings: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      db.plants.push(plant);
      store.write(db);
      return toPlantResponse(plant);
    },

    getPlant(plantId) {
      return toPlantResponse(findPlant(store.read(), plantId));
    },

    searchPlants(query = {}) {
      const { limit, offset } = parsePage(query);
      const matches = (value, term) => !term || normalize(value).includes(normalize(term));
      const found = store
        .read()
        .plants.filter((plant) => matches(plant.name, query.name) && matches(plant.category, query.category));
      return {
        items: found.slice(offset, offset + limit).map(toPlantResponse),
        page: { limit, offset, total: found.length },
      };
    },

    createOrder(body) {
      const { plantId, quantity } = parseOrder(body);
      const db = store.read();
      const plant = findPlant(db, plantId);
      if (plant.stockQuantity < quantity) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', 'Not enough stock for this order', [
          { field: 'quantity', issue: `only ${plant.stockQuantity} in stock` },
        ]);
      }
      const orderId = `ORD-${String(db.nextOrderNumber).padStart(4, '0')}`;
      const order = {
        orderId,
        plantId,
        quantity,
        unitPriceCents: plant.priceCents,
        totalPriceCents: plant.priceCents * quantity,
        status: 'CONFIRMED',
        receipt: { path: `data/receipts/${orderId}.md` },
        createdAt: now(),
      };
      plant.stockQuantity -= quantity;
      plant.updatedAt = order.createdAt;
      db.orders.push(order);
      db.nextOrderNumber += 1;

      // Receipt first: if either write fails, stock stays unchanged.
      store.writeReceipt(orderId, renderReceipt(order, plant));
      try {
        store.write(db);
      } catch (error) {
        store.removeReceipt(orderId);
        throw error;
      }
      return order;
    },

    getOrder(orderId) {
      const order = store.read().orders.find((candidate) => candidate.orderId === orderId);
      if (!order) throw new AppError(404, 'NOT_FOUND', 'Order not found');
      return order;
    },

    addRating(plantId, body) {
      const rating = parseRating(body);
      const db = store.read();
      const plant = findPlant(db, plantId);
      const createdAt = now();
      plant.ratings.push({ rating, createdAt });
      plant.updatedAt = createdAt;
      store.write(db);
      return { plantId, rating, createdAt };
    },

    getRatingSummary(plantId) {
      return { plantId, ...summarize(findPlant(store.read(), plantId).ratings) };
    },
  };
}

module.exports = { createService };
