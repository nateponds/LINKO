import assert from "node:assert/strict";
import test from "node:test";
import { invoiceTotals } from "./invoiceTotals.js";

test("invoice totals use saved line amounts and the issued total for delivery", () => {
  const items = [{ line_total: "3060.00" }, { line_total: "900.00" }];
  assert.deepEqual(invoiceTotals({ items, total: "4110.00" }), {
    merchandiseSubtotal: 3960,
    deliveryFee: 150,
    adjustment: 0,
    total: "4110.00",
  });
});

test("invoice totals derive to the centavo with no fee or a negative adjustment", () => {
  const items = [{ line_total: "0.10" }, { line_total: "0.20" }];
  assert.deepEqual(invoiceTotals({ items, total: "0.30" }), {
    merchandiseSubtotal: 0.30,
    deliveryFee: 0,
    adjustment: 0,
    total: "0.30",
  });
  assert.deepEqual(invoiceTotals({ items, total: "0.29" }), {
    merchandiseSubtotal: 0.30,
    deliveryFee: 0,
    adjustment: -0.01,
    total: "0.29",
  });
});

test("invoice totals leave the fee and adjustment unknown without an issued total", () => {
  const items = [{ line_total: "10.00" }];
  for (const total of [null, undefined]) {
    assert.deepEqual(invoiceTotals({ items, total }), {
      merchandiseSubtotal: 10,
      deliveryFee: null,
      adjustment: null,
      total,
    });
  }
  assert.equal(invoiceTotals({ items, total: 0 }).adjustment, -10);
});
