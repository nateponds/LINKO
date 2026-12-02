import assert from "node:assert/strict";
import test from "node:test";
import {
  clearStorefrontFilters,
  formatSupplierAddress,
  readStorefrontState,
  storefrontChips,
  storefrontProductQuery,
  updateStorefrontParams,
} from "./storefrontUrl.js";

test("storefront state reads namespaced keys and defaults to featured", () => {
  const state = readStorefrontState("?q=rice&product_q=%20brown%20%20rice%20&category_id=4&product_page=2");
  assert.equal(state.q, "brown rice");
  assert.equal(state.categoryId, "4");
  assert.equal(state.page, 2);
  assert.equal(state.limit, 25);
  assert.equal(state.sort, "featured");
  assert.equal(state.stockStatus, "");
});

test("storefront state drops values the API would reject", () => {
  const state = readStorefrontState("?category_id=2147483648&sort=cheapest&stock_status=attention&product_limit=30");
  assert.equal(state.categoryId, "");
  assert.equal(state.sort, "featured");
  assert.equal(state.stockStatus, "");
  assert.equal(state.limit, 25);
  assert.equal(readStorefrontState("?category_id=04").categoryId, "");
  assert.equal(readStorefrontState("?category_id=-1").categoryId, "");
});

test("storefront product query is scoped to the supplier", () => {
  const state = readStorefrontState("?product_q=oil&stock_status=low_stock&sort=price_desc");
  assert.deepEqual(storefrontProductQuery("7", state), {
    business_id: "7",
    q: "oil",
    category_id: "",
    stock_status: "low_stock",
    sort: "price_desc",
    page: 1,
    limit: 25,
  });
});

test("filter changes reset the page but keep the open product and page size", () => {
  const next = updateStorefrontParams("?product_page=3&product_limit=50&product_id=9", { category_id: 5, sort: "" });
  assert.equal(next.get("category_id"), "5");
  assert.equal(next.get("product_page"), null);
  assert.equal(next.get("product_limit"), "50");
  assert.equal(next.get("product_id"), "9");
  assert.equal(next.has("sort"), false);

  const cleared = clearStorefrontFilters("?product_q=a&category_id=2&stock_status=in_stock&sort=name&product_id=9");
  assert.equal(cleared.toString(), "product_id=9");
});

test("chips name the category and skip the sort order", () => {
  const state = readStorefrontState("?product_q=salt&category_id=3&stock_status=in_stock&sort=name");
  assert.deepEqual(
    storefrontChips(state, "Condiments").map((chip) => chip.label),
    ["“salt”", "Condiments", "In stock only"],
  );
  assert.deepEqual(storefrontChips(readStorefrontState(""), ""), []);
});

test("supplier address joins only the parts that exist", () => {
  assert.equal(
    formatSupplierAddress({ street_address: " 12 Rizal St ", city_municipality: "Cebu City", province: "Cebu" }),
    "12 Rizal St, Cebu City, Cebu",
  );
  assert.equal(formatSupplierAddress({ city_municipality: "Davao City", province: null }), "Davao City");
  assert.equal(formatSupplierAddress({ city_municipality: " ", city: "Lapu-Lapu City", province: "Cebu" }), "Lapu-Lapu City, Cebu");
  assert.equal(formatSupplierAddress(null), "");
});
