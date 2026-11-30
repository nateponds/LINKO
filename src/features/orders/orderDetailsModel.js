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

export function buildOrderDetails(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const estimatedDays = Number(order?.estimated_days);

  return {
    items,
    itemCount: getOrderItemCount(order),
    merchandiseSubtotal: order?.merchandise_subtotal ?? 0,
    deliveryFee: order?.delivery_fee ?? 0,
    orderTotal: order?.total ?? 0,
    tierName:
      order?.tier_name ??
      (order?.tier_id != null ? `Tier ${order.tier_id}` : "Delivery"),
    deliverySpeed:
      Number.isInteger(estimatedDays) && estimatedDays > 0
        ? `${estimatedDays}-day delivery`
        : "Delivery speed unavailable",
  };
}
