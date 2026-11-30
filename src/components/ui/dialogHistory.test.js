import assert from "node:assert/strict";
import test from "node:test";
import { nextDialogId } from "./dialogHistory.js";

test("dialog ids are unique without crypto.randomUUID", () => {
  const ids = Array.from({ length: 50 }, () => nextDialogId());
  assert.equal(new Set(ids).size, ids.length);
});

test("dialog ids share a per-load prefix and count up", () => {
  const [prefixA, countA] = nextDialogId().split("-");
  const [prefixB, countB] = nextDialogId().split("-");
  assert.equal(prefixA, prefixB);
  assert.ok(prefixA.length > 0);
  assert.equal(Number(countB), Number(countA) + 1);
});
