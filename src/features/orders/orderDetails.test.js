import test from "node:test";
import assert from "node:assert/strict";
import { buildOrderDetails, formatOrderAddress, getOrderItemCount } from "./orderDetailsModel.js";

test("list-order item counts remain available before details load", () => {
  assert.equal(getOrderItemCount({ item_count: 4 }), 4);
  assert.equal(getOrderItemCount({}), 0);
});

test("delivery addresses include available parts without blank separators", () => {
  assert.equal(
    formatOrderAddress({
      label: "Ignored display label",
      street_address: "123 Rizal Street",
      barangay: "Barangay Centro",
      city_municipality: "Cebu City",
      province: "Cebu",
      postal_code: "6000",
    }),
    "123 Rizal Street, Barangay Centro, Cebu City, Cebu, 6000",
  );
  assert.equal(
    formatOrderAddress({ city_municipality: "Cebu City", province: "Cebu" }),
    "Cebu City, Cebu",
  );
  assert.equal(formatOrderAddress(null), "");
});

test("order details map backend totals and service tier metadata", () => {
  const details = buildOrderDetails({
    tier_id: 1,
    tier_name: "Standard",
    estimated_days: 3,
    merchandise_subtotal: "320.95",
    delivery_fee: "50.00",
    total: "370.95",
    items: [
      { quantity: 2, line_total: "301.00" },
      { quantity: 1, line_total: "19.95" },
    ],
  });

  assert.equal(details.itemCount, 3);
  assert.equal(details.merchandiseSubtotal, "320.95");
  assert.equal(details.deliveryFee, "50.00");
  assert.equal(details.orderTotal, "370.95");
  assert.equal(details.tierName, "Standard");
  assert.equal(details.deliverySpeed, "3-day delivery");
});

test("missing tier metadata falls back without hiding order details", () => {
  const details = buildOrderDetails({
    tier_id: 99,
    tier_name: null,
    estimated_days: null,
    merchandise_subtotal: "25.00",
    delivery_fee: "0.00",
    total: "25.00",
    items: [],
  });

  assert.deepEqual(details.items, []);
  assert.equal(details.tierName, "Tier 99");
  assert.equal(details.deliverySpeed, "Delivery speed unavailable");
  assert.equal(details.orderTotal, "25.00");
});
