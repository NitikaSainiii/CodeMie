const { ApiError } = require('./errors');
const { parseOrder } = require('./validation');
const { renderReceipt } = require('./receipt');

function createOrderService(store, now = () => new Date()) {
  // Synchronous throughout, so two requests in one process cannot interleave.
  function confirmOrder(body) {
    const requested = parseOrder(body);
    const db = store.load();
    const matched = requested.map((line) => ({ ...line, plant: db.plants.find((p) => p.id === line.plantId) }));

    const unknown = matched.flatMap((line, i) =>
      line.plant ? [] : [{ field: `lines[${i}].plantId`, reason: `plantId '${line.plantId}' does not exist` }]);
    if (unknown.length > 0) {
      throw new ApiError(404, 'PLANT_NOT_FOUND', 'Unknown plantId in order lines', unknown);
    }

    const short = matched.flatMap((line, i) =>
      line.quantity <= line.plant.stockQuantity ? [] : [{
        field: `lines[${i}].quantity`,
        reason: `requested ${line.quantity} exceeds stock ${line.plant.stockQuantity} for plantId '${line.plantId}'`,
      }]);
    if (short.length > 0) {
      throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Requested quantity exceeds available stock', short);
    }

    const orderId = `ORD-${String(db.nextOrderNumber).padStart(4, '0')}`;
    const order = {
      orderId,
      createdAt: now().toISOString(),
      lines: matched.map((l) => ({ plantId: l.plantId, plantName: l.plant.name, quantity: l.quantity })),
    };
    for (const line of matched) line.plant.stockQuantity -= line.quantity;
    db.nextOrderNumber += 1;

    // Receipt first: stock is only committed once the receipt exists.
    store.writeReceipt(orderId, renderReceipt(order));
    try {
      store.save(db);
    } catch (error) {
      store.removeReceipt(orderId);
      throw error;
    }
    return { ...order, receiptPath: `data/receipts/${orderId}.md` };
  }

  return { confirmOrder };
}

module.exports = { createOrderService };
