import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_PERIOD,
  ORDER_STATUS_KEYS,
  buildBusinessDrilldowns,
  buildBusinessesHref,
  buildTrendPoints,
  businessFilterChips,
  businessTypeLabel,
  canToggleBusinessVerification,
  formatTrendLabel,
  normalizeAnalytics,
  readBusinessFilters,
} from "./adminAnalytics.js";

const SAMPLE_ANALYTICS = {
  period: "7d",
  window: { from: "2026-11-24", to: "2026-11-30" },
  businesses: {
    total: 12,
    buyers: 5,
    wholesalers: 4,
    logistics: 1,
    pendingVerification: 2,
    newInPeriod: 3,
  },
  orders: {
    total: 40,
    byStatus: { pending: 6, delivered: 20 },
    grossPlacedOrderValue: 12345.5,
    trend: [
      { date: "2026-11-29", orders: 4, value: 800 },
      { date: "2026-11-30", orders: 6, value: 1200.25 },
    ],
  },
};

test("normalizeAnalytics passes a well-formed payload through", () => {
  const clean = normalizeAnalytics(SAMPLE_ANALYTICS);
  assert.equal(clean.period, "7d");
  assert.deepEqual(clean.window, { from: "2026-11-24", to: "2026-11-30" });
  assert.deepEqual(clean.businesses, SAMPLE_ANALYTICS.businesses);
  assert.equal(clean.orders.total, 40);
  assert.equal(clean.orders.grossPlacedOrderValue, 12345.5);
  assert.equal(clean.orders.byStatus.pending, 6);
  assert.equal(clean.orders.byStatus.delivered, 20);
  assert.deepEqual(clean.orders.trend, SAMPLE_ANALYTICS.orders.trend);
});

test("normalizeAnalytics zero-fills missing statuses and malformed values", () => {
  const clean = normalizeAnalytics(SAMPLE_ANALYTICS);
  assert.deepEqual(
    Object.keys(clean.orders.byStatus).sort(),
    [...ORDER_STATUS_KEYS].sort(),
  );
  for (const status of ORDER_STATUS_KEYS) {
    if (status !== "pending" && status !== "delivered") {
      assert.equal(clean.orders.byStatus[status], 0, status);
    }
  }
});

test("normalizeAnalytics falls back to safe defaults for garbage input", () => {
  const clean = normalizeAnalytics(null);
  assert.equal(clean.period, DEFAULT_PERIOD);
  assert.deepEqual(clean.window, { from: null, to: null });
  assert.deepEqual(clean.businesses, {
    total: 0,
    buyers: 0,
    wholesalers: 0,
    logistics: 0,
    pendingVerification: 0,
    newInPeriod: 0,
  });
  assert.equal(clean.orders.total, 0);
  assert.equal(clean.orders.grossPlacedOrderValue, 0);
  assert.deepEqual(clean.orders.trend, []);
  for (const status of ORDER_STATUS_KEYS) {
    assert.equal(clean.orders.byStatus[status], 0, status);
  }
});

test("normalizeAnalytics clamps invalid periods, counts, and trend rows", () => {
  const clean = normalizeAnalytics({
    period: "week",
    window: { from: 42, to: null },
    businesses: { total: -3, buyers: "8", wholesalers: Number.NaN },
    orders: {
      total: "12",
      byStatus: { pending: -1, shipped: 2.7 },
      grossPlacedOrderValue: "not-a-number",
      trend: "nope",
    },
  });
  assert.equal(clean.period, DEFAULT_PERIOD);
  assert.equal(clean.businesses.total, 0);
  assert.equal(clean.businesses.buyers, 8);
  assert.equal(clean.businesses.wholesalers, 0);
  assert.equal(clean.orders.total, 12);
  assert.equal(clean.orders.byStatus.pending, 0);
  assert.equal(clean.orders.byStatus.shipped, 3);
  assert.equal(clean.orders.grossPlacedOrderValue, 0);
  assert.deepEqual(clean.orders.trend, []);
});

test("formatTrendLabel renders UTC-pinned short dates and blanks invalid ones", () => {
  assert.equal(formatTrendLabel("2026-11-01"), "Nov 1");
  assert.equal(formatTrendLabel("2026-01-15"), "Jan 15");
  assert.equal(formatTrendLabel("not-a-date"), "");
  assert.equal(formatTrendLabel(null), "");
});

test("buildTrendPoints adds labels and tolerates non-array input", () => {
  const points = buildTrendPoints(SAMPLE_ANALYTICS.orders.trend);
  assert.deepEqual(
    points.map((point) => point.label),
    ["Nov 29", "Nov 30"],
  );
  assert.equal(points[0].orders, 4);
  assert.deepEqual(buildTrendPoints(undefined), []);
});

test("buildBusinessDrilldowns links each business KPI to its exact cohort", () => {
  const drilldowns = buildBusinessDrilldowns(normalizeAnalytics(SAMPLE_ANALYTICS));
  assert.deepEqual(
    drilldowns.map((tile) => tile.key),
    ["total", "buyers", "wholesalers", "logistics", "pendingVerification", "newInPeriod"],
  );
  assert.deepEqual(
    drilldowns.map((tile) => tile.href),
    [
      "/admin",
      "/admin?type=buyer",
      "/admin?type=wholesaler",
      "/admin?type=logistics",
      "/admin?is_verified=false",
      "/admin?from=2026-11-24&to=2026-11-30",
    ],
  );
  assert.deepEqual(
    drilldowns.map((tile) => tile.value),
    [12, 5, 4, 1, 2, 3],
  );
});

test("buildBusinessDrilldowns keeps order KPIs out of the links", () => {
  const drilldowns = buildBusinessDrilldowns(normalizeAnalytics(SAMPLE_ANALYTICS));
  assert.ok(drilldowns.every((tile) => !tile.key.startsWith("orders")));
});

test("buildBusinessDrilldowns survives a missing analytics payload", () => {
  const drilldowns = buildBusinessDrilldowns(null);
  assert.ok(drilldowns.every((tile) => tile.value === 0));
  assert.equal(drilldowns[0].href, "/admin");
  assert.equal(drilldowns.at(-1).href, "/admin");
});

test("buildBusinessesHref serializes only allowlisted non-empty filters", () => {
  assert.equal(
    buildBusinessesHref("/admin", { type: "buyer", is_verified: "false" }),
    "/admin?type=buyer&is_verified=false",
  );
  assert.equal(
    buildBusinessesHref("/admin", { type: "buyer", page: 3, q: "fresh" }),
    "/admin?type=buyer",
  );
  assert.equal(buildBusinessesHref("/admin", {}), "/admin");
  assert.equal(buildBusinessesHref("/admin"), "/admin");
});

test("readBusinessFilters keeps valid drilldown values", () => {
  assert.deepEqual(
    readBusinessFilters("?type=buyer&is_verified=false&from=2026-11-01&to=2026-11-30"),
    { type: "buyer", is_verified: "false", from: "2026-11-01", to: "2026-11-30" },
  );
  assert.deepEqual(readBusinessFilters(""), {
    type: undefined,
    is_verified: undefined,
    from: undefined,
    to: undefined,
  });
});

test("readBusinessFilters drops malformed values instead of forwarding them", () => {
  assert.deepEqual(
    readBusinessFilters("?type=platform_admin&is_verified=1&from=2026-13-01&to=2026-02-30"),
    { type: undefined, is_verified: undefined, from: undefined, to: undefined },
  );
  assert.equal(readBusinessFilters("?type=wholesaler").type, "wholesaler");
  assert.equal(readBusinessFilters("?from=20261101").from, undefined);
});

test("readBusinessFilters drops reversed from/to windows wholesale", () => {
  assert.deepEqual(
    readBusinessFilters("?from=2026-11-10&to=2026-11-01"),
    { type: undefined, is_verified: undefined, from: undefined, to: undefined },
  );
  // One-sided windows and ordered pairs still pass through.
  assert.deepEqual(readBusinessFilters("?from=2026-11-10"), {
    type: undefined,
    is_verified: undefined,
    from: "2026-11-10",
    to: undefined,
  });
});

test("businessTypeLabel capitalizes known types and blanks junk", () => {
  assert.equal(businessTypeLabel("buyer"), "Buyer");
  assert.equal(businessTypeLabel("logistics"), "Logistics");
  assert.equal(businessTypeLabel(""), "");
  assert.equal(businessTypeLabel(null), "");
});

test("businessFilterChips describes applied filters with their clear targets", () => {
  const chips = businessFilterChips({
    type: "buyer",
    is_verified: "false",
    from: "2026-11-01",
    to: "2026-11-30",
  });
  assert.deepEqual(
    chips.map((chip) => chip.label),
    ["Type: Buyer", "Pending verification", "Created: 2026-11-01 to 2026-11-30"],
  );
  assert.deepEqual(chips[0].clears, ["type"]);
  assert.deepEqual(chips[1].clears, ["is_verified"]);
  assert.deepEqual(chips[2].clears, ["from", "to"]);
});

test("businessFilterChips handles partial windows and empty filter sets", () => {
  assert.deepEqual(businessFilterChips({ from: "2026-11-01" }), [
    { key: "created", label: "Created: 2026-11-01 to any", clears: ["from", "to"] },
  ]);
  assert.deepEqual(businessFilterChips({ is_verified: "true" }), [
    { key: "is_verified", label: "Verified", clears: ["is_verified"] },
  ]);
  assert.deepEqual(businessFilterChips({}), []);
  assert.deepEqual(businessFilterChips(null), []);
});

test("canToggleBusinessVerification excludes non-marketplace businesses", () => {
  // Marketplace businesses keep the verify toggle.
  assert.equal(canToggleBusinessVerification({ business_type: "buyer" }), true);
  assert.equal(canToggleBusinessVerification({ business_type: "wholesaler" }), true);
  // Platform ("other") and logistics orgs never sell on the marketplace.
  assert.equal(canToggleBusinessVerification({ business_type: "other" }), false);
  assert.equal(canToggleBusinessVerification({ business_type: "logistics" }), false);
  // Malformed rows stay non-throwing and fall back to allowed.
  assert.equal(canToggleBusinessVerification({}), true);
  assert.equal(canToggleBusinessVerification(null), true);
});
