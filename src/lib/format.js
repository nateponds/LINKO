/* Shared display formatters for the logistics pages. */

export const statusClass = (status) =>
  (status || "unknown").toLowerCase().replace(/\s+/g, "-");

export function peso(n) {
  if (n == null) return "-";
  const amount = Number(n).toLocaleString("en-PH", { minimumFractionDigits: 2 });
  return amount.startsWith("-") ? `-₱${amount.slice(1)}` : `₱${amount}`;
}

export const shortDate = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" })
    : "-";

// `cls` pairs with the solid .status pills; `variant` maps to the soft Badge
// variants used on marketplace cards and the product modal.
export function stockBadge(status) {
  if (status === "out_of_stock") return { label: "Out of Stock", cls: "out-of-stock", variant: "danger" };
  if (status === "low_stock") return { label: "Low Stock", cls: "low-on-stock", variant: "warning" };
  return { label: "In Stock", cls: "in-stock", variant: "success" };
}
