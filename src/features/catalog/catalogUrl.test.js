import assert from "node:assert/strict";
import test from "node:test";
import {
  activeFilterCount,
  catalogChips,
  clearCatalogFilters,
  hasCatalogFilters,
  isUnmatchedCategory,
  productQuery,
  readCatalogState,
  supplierQuery,
  updateCatalogParams,
} from "./catalogUrl.js";

test("catalog state defaults to the route's tab and featured sort", () => {
  assert.equal(readCatalogState("").tab, "products");
  assert.equal(readCatalogState("", { defaultTab: "wholesalers" }).tab, "wholesalers");
  assert.equal(readCatalogState("?tab=wholesalers").tab, "wholesalers");
  assert.equal(readCatalogState("?tab=bogus", { defaultTab: "wholesalers" }).tab, "wholesalers");
  assert.equal(readCatalogState("").sort, "featured");
});

test("catalog state rejects unknown filters instead of sending them to the API", () => {
  const state = readCatalogState("?stock_status=attention&min_price=-1&max_price=abc&verified_only=yes&sort=random");
  assert.equal(state.stockStatus, "");
  assert.equal(state.minPrice, "");
  assert.equal(state.maxPrice, "");
  assert.equal(state.verifiedOnly, false);
  assert.equal(state.sort, "featured");
  assert.equal(hasCatalogFilters(state), false);
});

test("product-only sorts fall back to featured for wholesalers", () => {
  const state = readCatalogState("?tab=wholesalers&sort=price_desc");
  assert.equal(state.sort, "featured");
  assert.equal(state.productSort, "price_desc");
  assert.equal(state.supplierSort, "featured");
  assert.equal(readCatalogState("?tab=wholesalers&sort=name").supplierSort, "name");
});

test("a reversed price range drops the ceiling", () => {
  const state = readCatalogState("?min_price=500&max_price=100");
  assert.equal(state.minPrice, "500");
  assert.equal(state.maxPrice, "");
});

test("filter counts and chips cover every narrowing filter", () => {
  const state = readCatalogState("?q=rice&category=Grains&stock_status=in_stock&min_price=10&max_price=90&verified_only=true");
  assert.equal(activeFilterCount(state), 4);
  assert.equal(hasCatalogFilters(state), true);
  assert.deepEqual(catalogChips(state).map((chip) => chip.key), ["q", "category", "stock_status", "price", "verified_only"]);
  assert.deepEqual(catalogChips(state).find((chip) => chip.key === "price").clear, { min_price: null, max_price: null });
  assert.equal(hasCatalogFilters(readCatalogState("?q=rice")), true);
  assert.equal(activeFilterCount(readCatalogState("?q=rice")), 0);
});

test("product-only filters do not count or show chips on the Wholesalers tab", () => {
  const search = "q=rice&category=Grains&stock_status=in_stock&min_price=10&max_price=90&verified_only=true";
  const wholesalers = readCatalogState(`?${search}&tab=wholesalers`);
  assert.equal(activeFilterCount(wholesalers), 2);
  assert.equal(hasCatalogFilters(wholesalers), true);
  assert.deepEqual(catalogChips(wholesalers).map((chip) => chip.key), ["q", "category", "verified_only"]);

  const onlyHidden = readCatalogState("?stock_status=in_stock&min_price=10&tab=wholesalers");
  assert.equal(activeFilterCount(onlyHidden), 0);
  assert.equal(hasCatalogFilters(onlyHidden), false);
  assert.deepEqual(catalogChips(onlyHidden), []);

  // The params survive a tab switch, so Products shows them again.
  const switched = updateCatalogParams(`?${search}&tab=wholesalers`, { tab: "products" });
  assert.equal(switched.get("stock_status"), "in_stock");
  assert.equal(switched.get("min_price"), "10");
  const products = readCatalogState(switched);
  assert.equal(activeFilterCount(products), 4);
  assert.deepEqual(catalogChips(products).map((chip) => chip.key), ["q", "category", "stock_status", "price", "verified_only"]);
});

test("an unmatched category is flagged only after categories loaded successfully", () => {
  const categories = [{ category_id: 1, category_name: "Grains" }];
  const unknown = readCatalogState("?category=Foo");
  assert.equal(isUnmatchedCategory(unknown, categories, { loaded: true }), true);
  assert.equal(isUnmatchedCategory(readCatalogState("?category=Grains"), categories, { loaded: true }), false);
  assert.equal(isUnmatchedCategory(readCatalogState(""), categories, { loaded: true }), false);
  assert.equal(isUnmatchedCategory(unknown, categories, { loaded: false }), false);
  assert.equal(isUnmatchedCategory(unknown, [], { loaded: true, failed: true }), false);
});

test("filter updates reset both result pages but tab switches do not", () => {
  const search = "?q=rice&product_page=3&supplier_page=2&product_limit=25&product_id=9";
  const filtered = updateCatalogParams(search, { stock_status: "low_stock" });
  assert.equal(filtered.get("stock_status"), "low_stock");
  assert.equal(filtered.get("product_page"), null);
  assert.equal(filtered.get("supplier_page"), null);
  assert.equal(filtered.get("product_limit"), "25");
  assert.equal(filtered.get("product_id"), "9");

  const switched = updateCatalogParams(search, { tab: "wholesalers" });
  assert.equal(switched.get("tab"), "wholesalers");
  assert.equal(switched.get("product_page"), "3");

  assert.equal(updateCatalogParams("?tab=wholesalers", { tab: "products" }).get("tab"), null);
  assert.equal(
    updateCatalogParams("?tab=products", { tab: "wholesalers" }, { defaultTab: "wholesalers" }).get("tab"),
    null,
  );
  assert.equal(updateCatalogParams("?verified_only=true", { verified_only: false }).get("verified_only"), null);
});

test("clearing filters keeps the open tab and product detail", () => {
  const cleared = clearCatalogFilters("?q=rice&category=Grains&tab=wholesalers&product_id=4&supplier_page=2&sort=name");
  assert.equal(cleared.toString(), "tab=wholesalers&product_id=4");
});

test("API queries only send filters each list supports", () => {
  const state = readCatalogState("?q=rice&stock_status=in_stock&min_price=5&verified_only=true&sort=price_asc");
  assert.deepEqual(productQuery(state, { categoryId: 3, page: 2, limit: 25 }), {
    q: "rice",
    category_id: 3,
    stock_status: "in_stock",
    min_price: "5",
    max_price: "",
    verified_only: "true",
    sort: "price_asc",
    page: 2,
    limit: 25,
  });
  assert.deepEqual(supplierQuery(state, { categoryId: 3, page: 1, limit: 10 }), {
    q: "rice",
    category_id: 3,
    verified_only: "true",
    sort: "featured",
    page: 1,
    limit: 10,
  });
});
