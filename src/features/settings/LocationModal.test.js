import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("location modal footer buttons share one size and keep the clear-pin guard", async () => {
  const modal = await readFile(new URL("./LocationModal.jsx", import.meta.url), "utf8");

  for (const label of ["Clear Pin", "Cancel", "Save address"]) {
    const button = modal.match(new RegExp(`<Button\\b[^>]*>[^<]*${label}[\\s\\S]*?</Button>`))?.[0] ?? "";
    assert.ok(button, `${label} button should render through shared Button`);
    assert.match(button, /size="sm"/, `${label} button should use size="sm"`);
  }

  assert.match(modal, /disabled=\{form\.latitude === "" && form\.longitude === ""\}/);
  assert.doesNotMatch(modal, /form\.latitude === savedForm\.latitude/);
});

test("location modal close guard keeps its original callback dependencies", async () => {
  const modal = await readFile(new URL("./LocationModal.jsx", import.meta.url), "utf8");
  assert.match(modal, /\}, \[dirty, onClose\]\);/);
  assert.doesNotMatch(modal, /\[dirty, onClose, setConfirmClose\]/);
});
