import assert from "node:assert/strict";
import { test } from "node:test";

import { compactPeso, peso, sharePercent } from "./dashboardFormat.js";

test("peso formats Philippine peso amounts and treats null as zero", () => {
  assert.match(peso(1234.5), /^₱\s?1,234\.50$/);
  assert.match(peso(0), /^₱\s?0(\.00)?$/);
  assert.match(peso(null), /^₱\s?0(\.00)?$/);
});

test("compactPeso abbreviates large amounts for chart labels", () => {
  assert.match(compactPeso(12500), /^₱\s?12\.5K$/);
  assert.match(compactPeso(950), /^₱\s?950$/);
});

test("sharePercent rounds a share to whole percent", () => {
  assert.equal(sharePercent(0.426), "43%");
  assert.equal(sharePercent(0), "0%");
  assert.equal(sharePercent(undefined), "0%");
});
