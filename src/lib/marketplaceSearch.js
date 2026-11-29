export function normalizeSearchQuery(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

export function marketplaceSearchPath({ q = "", category = "" } = {}) {
  const params = new URLSearchParams();
  const query = normalizeSearchQuery(q);
  const categoryName = String(category ?? "").trim();
  if (query) params.set("q", query);
  if (categoryName) params.set("category", categoryName);
  const text = params.toString();
  return text ? `/?${text}` : "/";
}
