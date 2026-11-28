import test from "node:test";
import assert from "node:assert/strict";
import { buildOrderDetails, formatOrderAddress, getOrderItemCount } from "./orderDetailsModel.js";

const tiers = [
  { tier_id: 1, tier_name: "Standard", estimated_days: 3 },
  { tier_id: 2, tier_name: "Express", estimated_days: 1 },
];

test("list-order item counts remain available before details load", () => {
  assert.equal(getOrderItemCount({ item_count: 4 }), 4);
  assert.equal(getOrderItemCount({}), 0);
});

test("delivery addresses include available parts without blank separators", () => {
  assert.equal(formatOrderAddress({
    label: "Ignored display label",
    street_address: "123 Rizal Street",
    barangay: "Barangay Centro",
    city_municipality: "Cebu City",
    province: "Cebu",
    postal_code: "6000",
  }), "123 Rizal Street, Barangay Centro, Cebu City, Cebu, 6000");
  assert.equal(formatOrderAddress({ city_municipality: "Cebu City", province: "Cebu" }), "Cebu City, Cebu");
  assert.equal(formatOrderAddress(null), "");
});

test("order details reconcile line items, delivery fee, total, and service speed", () => {
  const details = buildOrderDetails({
    tier_id: 1,
    total: "370.95",
    items: [
      { quantity: 2, line_total: "301.00" },
      { quantity: 1, line_total: "19.95" },
    ],
  }, tiers);

  assert.equal(details.itemCount, 3);
  assert.equal(details.merchandiseSubtotal, 320.95);
  assert.equal(details.deliveryFee, 50);
  assert.equal(details.orderTotal, 370.95);
  assert.equal(details.tierName, "Standard");
  assert.equal(details.deliverySpeed, "3-day delivery");
});

test("money reconciliation uses cents instead of binary floating-point sums", () => {
  const details = buildOrderDetails({
    tier_id: 2,
    total: "0.80",
    items: [{ quantity: 1, line_total: "0.10" }, { quantity: 2, line_total: "0.20" }],
  }, tiers);

  assert.equal(details.merchandiseSubtotal, 0.3);
  assert.equal(details.deliveryFee, 0.5);
  assert.equal(details.deliverySpeed, "1-day delivery");
});

test("missing tier metadata falls back without hiding order details", () => {
  const details = buildOrderDetails({ tier_id: 99, total: "25.00", items: [] }, []);

  assert.deepEqual(details.items, []);
  assert.equal(details.tierName, "Tier 99");
  assert.equal(details.deliverySpeed, "Delivery speed unavailable");
  assert.equal(details.orderTotal, 25);
});
