import assert from "node:assert/strict";
import test from "node:test";
import { formatEstimatedDays } from "./tierFormatting.js";

test("formatEstimatedDays singularizes a single day", () => {
  assert.equal(formatEstimatedDays(1), "1 day");
  assert.equal(formatEstimatedDays("1"), "1 day");
});

test("formatEstimatedDays pluralizes every other positive integer", () => {
  assert.equal(formatEstimatedDays(2), "2 days");
  assert.equal(formatEstimatedDays(3), "3 days");
  assert.equal(formatEstimatedDays("7"), "7 days");
});

test("formatEstimatedDays keeps legacy rendering for non-positive or malformed values", () => {
  assert.equal(formatEstimatedDays(0), "0 days");
  assert.equal(formatEstimatedDays(-2), "-2 days");
  assert.equal(formatEstimatedDays("abc"), "abc days");
  assert.equal(formatEstimatedDays(""), " days");
  assert.equal(formatEstimatedDays(undefined), "undefined days");
});
