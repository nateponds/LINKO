import assert from "node:assert/strict";
import test from "node:test";
import { matchesStoreBusiness } from "./storeOwnership.js";

test("store ownership requires two present business IDs", () => {
  assert.equal(matchesStoreBusiness(undefined, undefined), false);
  assert.equal(matchesStoreBusiness(null, null), false);
  assert.equal(matchesStoreBusiness(null, 42), false);
  assert.equal(matchesStoreBusiness(42, undefined), false);
});

test("store ownership compares numeric and serialized business IDs", () => {
  assert.equal(matchesStoreBusiness(42, "42"), true);
  assert.equal(matchesStoreBusiness(42, "43"), false);
});
