// Product sort and stock options shared by the marketplace catalog and
// supplier storefronts. Values match GET /api/products `sort` and
// `stock_status`.

export const PRODUCT_SORTS = [
  { value: "featured", label: "Featured" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "name", label: "Name A–Z" },
  { value: "newest", label: "Newest" },
];

export const STOCK_FILTERS = [
  { value: "", label: "All products" },
  { value: "in_stock", label: "In stock only" },
  { value: "low_stock", label: "Low stock" },
];
