import assert from "node:assert/strict";
import test from "node:test";
import {
  SPEND_PERIOD_OPTIONS,
  spendPeriodLabel,
  spendSummaryNote,
  spendTopWholesaler,
} from "./spendSummary.js";

test("spend period options list both windows with stable labels", () => {
  assert.deepEqual(SPEND_PERIOD_OPTIONS, [
    { value: "30d", label: "Last 30 days" },
    { value: "all", label: "All time" },
  ]);
});

test("spendPeriodLabel resolves known periods and defaults unknown ones", () => {
  assert.equal(spendPeriodLabel("30d"), "Last 30 days");
  assert.equal(spendPeriodLabel("all"), "All time");
  assert.equal(spendPeriodLabel(undefined), "Last 30 days");
  assert.equal(spendPeriodLabel("nonsense"), "Last 30 days");
});

test("spendSummaryNote names the window and the excluded statuses", () => {
  assert.equal(spendSummaryNote("30d"), "Last 30 days · excludes Cancelled and Returned");
  assert.equal(spendSummaryNote("all"), "All time · excludes Cancelled and Returned");
});

test("spendTopWholesaler falls back when no top wholesaler exists", () => {
  assert.equal(spendTopWholesaler({ top_wholesaler: { business_name: "Cebu Fresh" } }), "Cebu Fresh");
  assert.equal(spendTopWholesaler({ top_wholesaler: null }), "No eligible orders");
  assert.equal(spendTopWholesaler({}), "No eligible orders");
  assert.equal(spendTopWholesaler(null), "No eligible orders");
});
