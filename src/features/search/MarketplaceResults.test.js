import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("discovery search wires product details and wholesaler cards together", async () => {
  const [page, results] = await Promise.all([
    readFile(new URL("../../pages/SupplierDiscoveryPage.jsx", import.meta.url), "utf8"),
    readFile(new URL("./MarketplaceResults.jsx", import.meta.url), "utf8"),
  ]);

  const searchResults = page.match(/<MarketplaceResults\b[^>]*\/>/)?.[0] ?? "";
  assert.match(searchResults, /SupplierCardComponent=\{WholesalerCard\}/);
  assert.match(searchResults, /onOpenProduct=\{openProduct\}/);
  assert.match(results, /<ProductCardComponent\b[^>]*onOpen=\{onOpenProduct\}/);
  assert.match(results, /<SupplierCardComponent\b[^>]*supplier=\{supplier\}/);
});
