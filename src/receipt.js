'use strict';

const escapeMarkdown = (value) => value.replace(/[\\`*_[\]<>#|]/g, '\\$&');

function renderReceipt(order, plant) {
  return [
    '# Purchase Receipt',
    '',
    `- Order ID: ${order.orderId}`,
    `- Date: ${order.createdAt}`,
    '',
    '## Item',
    `- Plant: ${escapeMarkdown(plant.name)} (${escapeMarkdown(plant.category)})`,
    `- Quantity: ${order.quantity}`,
    `- Unit Price: ${order.unitPriceCents} cents`,
    `- Total: ${order.totalPriceCents} cents`,
    '',
  ].join('\n');
}

module.exports = { renderReceipt };
