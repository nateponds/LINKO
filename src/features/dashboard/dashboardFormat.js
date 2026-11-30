// Display formatters shared by the seller dashboard page and its chart widgets.
const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const compactCurrency = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  notation: "compact",
  maximumFractionDigits: 1,
  // Compact currency keeps a trailing ".0" unless the minimum is pinned to 0.
  minimumFractionDigits: 0,
});

export const peso = (value) => currency.format(value ?? 0);
export const compactPeso = (value) => compactCurrency.format(value ?? 0);
export const sharePercent = (share) => `${Math.round((Number(share) || 0) * 100)}%`;
