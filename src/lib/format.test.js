import assert from "node:assert/strict";
import test from "node:test";
import { peso } from "./format.js";

test("peso puts the negative sign before the currency symbol", () => {
  assert.equal(peso(-0.01), "-₱0.01");
  assert.equal(peso("-1234.50"), "-₱1,234.50");
});

test("peso displays positive amounts, zero, and missing values", () => {
  assert.equal(peso("1234.50"), "₱1,234.50");
  assert.equal(peso(0), "₱0.00");
  assert.equal(peso(null), "-");
  assert.equal(peso(undefined), "-");
});
