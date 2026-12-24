const oneLine = (text) => String(text).replace(/[\r\n]+/g, ' ');

function renderReceipt({ orderId, createdAt, lines }) {
  const items = lines.map((l) => `- ${oneLine(l.plantId)} — ${oneLine(l.plantName)} — Qty: ${l.quantity}`);
  return [`# Receipt ${orderId}`, `Timestamp: ${createdAt}`, '', '## Items', ...items, ''].join('\n');
}

module.exports = { renderReceipt };
