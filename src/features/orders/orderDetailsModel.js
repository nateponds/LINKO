function toCents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

export function formatOrderAddress(address) {
  if (!address) return "";
  return [
    address.street_address,
    address.barangay,
    address.city_municipality,
    address.province,
    address.postal_code,
  ]
    .filter((part) => part && String(part).trim())
    .join(", ");
}

export function getOrderItemCount(order) {
  if (Array.isArray(order?.items)) {
    return order.items.reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);
  }

  const count = Number(order?.item_count);
  return Number.isFinite(count) ? count : 0;
}

export function buildOrderDetails(order, tiers = []) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const subtotalCents = items.reduce(
    (sum, item) => sum + toCents(item.line_total),
    0,
  );
  const totalCents = toCents(order?.total);
  const tier = Array.isArray(tiers)
    ? tiers.find((candidate) => Number(candidate.tier_id) === Number(order?.tier_id))
    : null;
  const estimatedDays = Number(tier?.estimated_days);

  return {
    items,
    itemCount: getOrderItemCount(order),
    merchandiseSubtotal: subtotalCents / 100,
    deliveryFee: (totalCents - subtotalCents) / 100,
    orderTotal: totalCents / 100,
    tierName: tier?.tier_name ?? (order?.tier_id != null ? `Tier ${order.tier_id}` : "Delivery"),
    deliverySpeed: Number.isInteger(estimatedDays) && estimatedDays > 0
      ? `${estimatedDays}-day delivery`
      : "Delivery speed unavailable",
  };
}
