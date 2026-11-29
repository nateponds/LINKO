import assert from "node:assert/strict";
import { test } from "node:test";

import { buildRevenueMix, buildStockHealth, buildTopProductsBars } from "./chartData.js";

test("buildRevenueMix ignores missing or empty product lists", () => {
  const empty = { total: 0, slices: [] };
  assert.deepEqual(buildRevenueMix(null), empty);
  assert.deepEqual(buildRevenueMix(undefined), empty);
  assert.deepEqual(buildRevenueMix([]), empty);
  assert.deepEqual(buildRevenueMix("nope"), empty);
});

test("buildRevenueMix drops zero-revenue products and ranks the rest", () => {
  const { total, slices } = buildRevenueMix([
    { name: "Alpha", revenue: 1000 },
    { name: "Zero", revenue: 0 },
    { name: "Beta", revenue: 3000 },
    { name: "Gamma", revenue: -5 },
  ]);

  assert.equal(total, 4000);
  assert.deepEqual(slices.map((slice) => slice.name), ["Beta", "Alpha"]);
  assert.deepEqual(slices.map((slice) => slice.share), [0.75, 0.25]);
  assert.deepEqual(slices.map((slice) => slice.tone), ["c1", "c2"]);
  assert.equal(slices[0].fill, "var(--chart-c1)");
});

test("buildRevenueMix falls back to a generic name for blank labels", () => {
  const { slices } = buildRevenueMix([{ revenue: 500 }, { name: "   ", revenue: 500 }]);
  assert.deepEqual(slices.map((slice) => slice.name), ["Unnamed product", "Unnamed product"]);
});

test("buildStockHealth splits listed products into healthy and low stock", () => {
  assert.deepEqual(buildStockHealth(40, 6), {
    total: 40,
    low: 6,
    healthy: 34,
    healthyShare: 34 / 40,
  });
});

test("buildStockHealth clamps invalid inputs", () => {
  assert.equal(buildStockHealth(10, 25).low, 10);
  assert.equal(buildStockHealth(10, -3).low, 0);
  assert.deepEqual(buildStockHealth(-2, 1), { total: 0, low: 0, healthy: 0, healthyShare: 0 });
  assert.deepEqual(buildStockHealth("x", "y"), { total: 0, low: 0, healthy: 0, healthyShare: 0 });
});

test("buildTopProductsBars truncates long names and keeps the full label", () => {
  const [bar] = buildTopProductsBars([
    { name: "Premium Organic Rice Berry 5kg", sku: " RICE-5 ", sold: 12, revenue: 6000 },
  ]);

  assert.equal(bar.fullName, "Premium Organic Rice Berry 5kg");
  assert.ok(bar.name.length <= 18);
  assert.ok(bar.name.endsWith("…"));
  assert.equal(bar.sku, "RICE-5");
  assert.equal(bar.sold, 12);
  assert.equal(bar.revenue, 6000);
});

test("buildTopProductsBars tolerates malformed rows", () => {
  const bars = buildTopProductsBars([null, {}, { name: "X", sold: -4, revenue: "abc" }]);

  assert.deepEqual(bars.map((bar) => bar.name), ["Unnamed product", "Unnamed product", "X"]);
  assert.deepEqual(bars.map((bar) => bar.sold), [0, 0, 0]);
  assert.deepEqual(bars.map((bar) => bar.revenue), [0, 0, 0]);
});

test("buildTopProductsBars ignores non-list input", () => {
  assert.deepEqual(buildTopProductsBars(undefined), []);
  assert.deepEqual(buildTopProductsBars("nope"), []);
});
