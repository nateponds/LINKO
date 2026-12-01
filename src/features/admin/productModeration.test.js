import assert from "node:assert/strict";
import test from "node:test";
import { productStatusLabel, takedownMeta } from "./productModeration.js";

test("productStatusLabel follows the is_hidden flag", () => {
  assert.equal(productStatusLabel({ is_hidden: true }), "Hidden");
  assert.equal(productStatusLabel({ is_hidden: false }), "Active");
});

test("productStatusLabel treats missing rows as active", () => {
  assert.equal(productStatusLabel(null), "Active");
  assert.equal(productStatusLabel(undefined), "Active");
  assert.equal(productStatusLabel({}), "Active");
});

test("takedownMeta returns the audit fields for a hidden product", () => {
  assert.deepEqual(
    takedownMeta({
      removal_reason: " Prohibited item ",
      removed_by_name: "Pia Platform Admin",
      removed_at: "2026-12-01T10:00:00.000Z",
    }),
    { reason: " Prohibited item ", actor: "Pia Platform Admin", removedAt: "2026-12-01T10:00:00.000Z" },
  );
});

test("takedownMeta degrades missing audit fields to dashes", () => {
  assert.deepEqual(
    takedownMeta({ removal_reason: "   ", removed_by_name: null, removed_at: null }),
    { reason: "-", actor: "-", removedAt: null },
  );
});

test("takedownMeta survives malformed input", () => {
  assert.deepEqual(takedownMeta(null), { reason: "-", actor: "-", removedAt: null });
  assert.deepEqual(takedownMeta("junk"), { reason: "-", actor: "-", removedAt: null });
  assert.deepEqual(takedownMeta(42), { reason: "-", actor: "-", removedAt: null });
});
