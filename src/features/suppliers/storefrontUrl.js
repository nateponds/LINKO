// URL state for a supplier storefront (/suppliers/:id). Keys are namespaced
// (product_q, not q) so the header's marketplace search never mirrors the
// in-store search box. Invalid values are dropped, not sent, so a hand-edited
// URL can't turn into an API 400.

import { readListUrlState } from "../../lib/pagination.js";
import { PRODUCT_SORTS, STOCK_FILTERS } from "../../lib/productFilters.js";

export const STORE_PRODUCT_LIST = { prefix: "product", defaultLimit: 25 };
export const STORE_CATEGORY_LIMIT = 50;
const MAX_INT = 2147483647;
const FILTER_KEYS = ["product_q", "category_id", "stock_status", "sort"];

function asParams(search) {
  return new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : search);
}

function readCategoryId(value) {
  if (!value || !/^[1-9]\d*$/.test(value)) return "";
  return Number(value) <= MAX_INT ? value : "";
}

export function readStorefrontState(search) {
  const params = asParams(search);
  const list = readListUrlState(params, STORE_PRODUCT_LIST);
  const stockParam = params.get("stock_status") ?? "";
  const sortParam = params.get("sort") ?? "";
  return {
    q: list.q.replace(/\s+/g, " ").trim(),
    page: list.page,
    limit: list.limit,
    categoryId: readCategoryId(params.get("category_id")),
    categoryQuery: (params.get("category_q") ?? "").trim(),
    stockStatus: STOCK_FILTERS.some((option) => option.value === stockParam) ? stockParam : "",
    sort: PRODUCT_SORTS.some((option) => option.value === sortParam) ? sortParam : "featured",
  };
}

export function storefrontProductQuery(supplierId, state) {
  return {
    business_id: supplierId,
    q: state.q,
    category_id: state.categoryId,
    stock_status: state.stockStatus,
    sort: state.sort,
    page: state.page,
    limit: state.limit,
  };
}

// Applies { key: value | null } changes and returns to page 1. product_id and
// the page size are left alone.
export function updateStorefrontParams(search, changes) {
  const params = asParams(search);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === undefined || value === "") params.delete(key);
    else params.set(key, String(value));
  }
  params.delete("product_page");
  return params;
}

export function clearStorefrontFilters(search) {
  const params = asParams(search);
  for (const key of [...FILTER_KEYS, "product_page"]) params.delete(key);
  return params;
}

// Dismissible chips; `clear` is a change set for updateStorefrontParams. The
// default sort is not a filter, so it never shows.
export function storefrontChips(state, categoryName) {
  const chips = [];
  if (state.q) chips.push({ key: "q", label: `“${state.q}”`, clear: { product_q: null } });
  if (state.categoryId) {
    chips.push({ key: "category", label: categoryName || "Category", clear: { category_id: null } });
  }
  if (state.stockStatus) {
    const option = STOCK_FILTERS.find((item) => item.value === state.stockStatus);
    chips.push({ key: "stock_status", label: option.label, clear: { stock_status: null } });
  }
  return chips;
}

export function formatSupplierAddress(supplier) {
  const municipality = supplier?.city_municipality;
  const city = typeof municipality === "string" ? municipality.trim() : "";
  return [supplier?.street_address, city || supplier?.city, supplier?.province]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean)
    .join(", ");
}
