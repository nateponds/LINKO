import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("compact invoice search retains replace-on-clear and the detail breakdown", async () => {
  const [page, styles] = await Promise.all([
    readFile(new URL("./InvoicePage.jsx", import.meta.url), "utf8"),
    readFile(new URL("./InvoicePage.css", import.meta.url), "utf8"),
  ]);

  const invoiceSearch = page.match(/<SearchField\b[\s\S]*?label="Search invoices"[\s\S]*?\/>/)?.[0] ?? "";
  assert.match(invoiceSearch, /\bcompact\b/);
  assert.match(invoiceSearch, /onClear=\{\(\) => search\.submit\("", \{ replace: true \}\)\}/);
  assert.match(page, /<Badge\b/);
  assert.match(page, /invoiceTotals\(invoice\)/);
  assert.match(styles, /\.invoice-items-table\s*\{\s*table-layout: fixed;/);
  assert.match(styles, /\.invoice-items-table \.invoice-item-extra\s*\{\s*display: none;/);
});
