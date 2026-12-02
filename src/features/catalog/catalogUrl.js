// URL state for the marketplace catalog explorer (/ and /suppliers). Every
// filter lives in the query string so results survive refresh, Back, and the
// ?product_id= detail overlay.

import { PRODUCT_SORTS, STOCK_FILTERS } from "../../lib/productFilters.js";

export { PRODUCT_SORTS, STOCK_FILTERS };

export const CATALOG_TABS = ["products", "wholesalers"];

export const SUPPLIER_SORTS = [
  { value: "featured", label: "Featured" },
  { value: "name", label: "Name A–Z" },
];

const FILTER_KEYS = ["q", "category", "stock_status", "min_price", "max_price", "verified_only", "sort"];
const PAGE_KEYS = ["product_page", "supplier_page"];

function asParams(search) {
  return new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : search);
}

function readPrice(value) {
  if (value === null) return "";
  const text = value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return "";
  return text;
}

export function sortsForTab(tab) {
  return tab === "wholesalers" ? SUPPLIER_SORTS : PRODUCT_SORTS;
}

function allowedSort(tab, sort) {
  return sortsForTab(tab).some((option) => option.value === sort) ? sort : "featured";
}

export function readCatalogState(search, { defaultTab = "products" } = {}) {
  const params = asParams(search);
  const tabParam = params.get("tab");
  const tab = CATALOG_TABS.includes(tabParam) ? tabParam : defaultTab;
  const stockParam = params.get("stock_status") ?? "";
  let minPrice = readPrice(params.get("min_price"));
  let maxPrice = readPrice(params.get("max_price"));
  // A reversed range would 400 on the API; drop the ceiling rather than fail.
  if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) maxPrice = "";
  const sortParam = params.get("sort") ?? "featured";

  return {
    q: (params.get("q") ?? "").replace(/\s+/g, " ").trim(),
    category: (params.get("category") ?? "").trim(),
    tab,
    sort: allowedSort(tab, sortParam),
    productSort: allowedSort("products", sortParam),
    supplierSort: allowedSort("wholesalers", sortParam),
    stockStatus: STOCK_FILTERS.some((option) => option.value === stockParam) ? stockParam : "",
    minPrice,
    maxPrice,
    verifiedOnly: params.get("verified_only") === "true",
  };
}

// Availability and price only exist on the Products tab. The URL keeps them
// while Wholesalers is open so returning to Products restores them, but they
// must not count as active there.
function productOnlyFilters(state) {
  const onProducts = state.tab === "products";
  return {
    stockStatus: onProducts ? state.stockStatus : "",
    hasPrice: onProducts && Boolean(state.minPrice || state.maxPrice),
  };
}

// Filters that narrow results (the sort order and tab do not count).
export function activeFilterCount(state) {
  const { stockStatus, hasPrice } = productOnlyFilters(state);
  return [state.category, stockStatus, hasPrice, state.verifiedOnly].filter(Boolean).length;
}

export function hasCatalogFilters(state) {
  return Boolean(state.q) || activeFilterCount(state) > 0;
}

function priceLabel({ minPrice, maxPrice }) {
  if (minPrice && maxPrice) return `₱${minPrice}–₱${maxPrice}`;
  if (minPrice) return `From ₱${minPrice}`;
  return `Up to ₱${maxPrice}`;
}

// Dismissible summary chips; each `clear` is a change set for updateCatalogParams.
export function catalogChips(state) {
  const chips = [];
  if (state.q) chips.push({ key: "q", label: `“${state.q}”`, clear: { q: null } });
  if (state.category) chips.push({ key: "category", label: state.category, clear: { category: null } });
  const { stockStatus, hasPrice } = productOnlyFilters(state);
  if (stockStatus) {
    const option = STOCK_FILTERS.find((item) => item.value === stockStatus);
    chips.push({ key: "stock_status", label: option.label, clear: { stock_status: null } });
  }
  if (hasPrice) {
    chips.push({ key: "price", label: priceLabel(state), clear: { min_price: null, max_price: null } });
  }
  if (state.verifiedOnly) chips.push({ key: "verified_only", label: "Verified only", clear: { verified_only: null } });
  return chips;
}

// True when ?category= names nothing in a category list that loaded fine. A
// failed or pending fetch never counts, so a transient error can't wipe a
// valid category from the URL.
export function isUnmatchedCategory(state, categories, { loaded, failed = false }) {
  if (!state.category || !loaded || failed) return false;
  return !categories.some((category) => category.category_name === state.category);
}

// Applies changes ({ key: value | null }) and sends both result lists back to
// page 1 whenever anything but the tab changes. Unrelated keys (product_id,
// page sizes) are preserved.
export function updateCatalogParams(search, changes, { defaultTab = "products" } = {}) {
  const params = asParams(search);
  let resetPages = false;
  for (const [key, value] of Object.entries(changes)) {
    if (key !== "tab") resetPages = true;
    const empty = value === null || value === undefined || value === "" || value === false;
    if (key === "tab" && value === defaultTab) params.delete("tab");
    else if (empty) params.delete(key);
    else params.set(key, String(value));
  }
  if (resetPages) for (const key of PAGE_KEYS) params.delete(key);
  return params;
}

export function clearCatalogFilters(search) {
  const params = asParams(search);
  for (const key of [...FILTER_KEYS, ...PAGE_KEYS]) params.delete(key);
  return params;
}

export function productQuery(state, { categoryId, page, limit }) {
  return {
    q: state.q,
    category_id: categoryId,
    stock_status: state.stockStatus,
    min_price: state.minPrice,
    max_price: state.maxPrice,
    verified_only: state.verifiedOnly ? "true" : undefined,
    sort: state.productSort,
    page,
    limit,
  };
}

export function supplierQuery(state, { categoryId, page, limit }) {
  return {
    q: state.q,
    category_id: categoryId,
    verified_only: state.verifiedOnly ? "true" : undefined,
    sort: state.supplierSort,
    page,
    limit,
  };
}
