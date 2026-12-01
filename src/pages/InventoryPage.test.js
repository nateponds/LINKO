import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("clearing inventory search replaces the current history entry", async () => {
  const page = await readFile(new URL("./InventoryPage.jsx", import.meta.url), "utf8");
  assert.match(
    page,
    /onClear=\{\(\) => search\.submit\("", \{ replace: true \}\)\}\s+label="Search inventory"/,
  );
});
