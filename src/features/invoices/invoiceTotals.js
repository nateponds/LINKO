function toCentavos(amount) {
  return Math.round(Number(amount) * 100);
}

export function invoiceTotals({ items = [], total }) {
  const subtotal = items.reduce((sum, item) => sum + toCentavos(item.line_total), 0);
  // The issued total includes the original delivery fee. Current tier prices can change.
  const difference = total == null ? null : toCentavos(total) - subtotal;

  return {
    merchandiseSubtotal: subtotal / 100,
    deliveryFee: difference == null ? null : Math.max(0, difference) / 100,
    adjustment: difference == null ? null : Math.min(0, difference) / 100,
    total,
  };
}
