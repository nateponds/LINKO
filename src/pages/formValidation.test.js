import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("register form checks required text fields and clears its error on input", async () => {
  const page = await readFile(new URL("./RegisterPage.jsx", import.meta.url), "utf8");

  for (const field of ["full_name", "email", "business_name"]) {
    assert.ok(page.includes(`["${field}", "Enter `), `${field} should have a required-field message`);
  }
  assert.match(page, /REQUIRED_FIELDS\.find\(\(\[field\]\) => !form\[field\]\.trim\(\)\)/);
  const setField = page.match(/function setField\([\s\S]*?\n {2}\}/)?.[0] ?? "";
  assert.match(setField, /setSubmitError\(""\)/);
});

test("admin parcel lookup clears its error when the parcel ID changes", async () => {
  const page = await readFile(new URL("./AdminDashboardPage.jsx", import.meta.url), "utf8");
  assert.match(page, /onChange=\{\(event\) => \{ setLookupId\(event\.target\.value\); setLookupError\(""\); \}\}/);
});
