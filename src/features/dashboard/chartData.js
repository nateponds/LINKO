// Pure transforms from the /api/dashboard payload to chart-ready series.
// Kept free of React and recharts so they stay trivially unit-testable.

// Categorical tone order for multi-slice charts. Hues come from DESIGN.md
// tokens and are declared as --chart-cN custom properties in dashboardCharts.css.
export const CHART_TONES = ["c1", "c2", "c3", "c4", "c5"];

const toneAt = (index) => CHART_TONES[index % CHART_TONES.length];

export function buildRevenueMix(products) {
  const entries = (Array.isArray(products) ? products : [])
    .map((product) => ({
      name: String(product?.name ?? "").trim() || "Unnamed product",
      value: Number(product?.revenue) || 0,
    }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value);

  const total = entries.reduce((sum, entry) => sum + entry.value, 0);

  return {
    total,
    slices: entries.map((entry, index) => {
      const tone = toneAt(index);
      return {
        ...entry,
        tone,
        fill: `var(--chart-${tone})`,
        share: total > 0 ? entry.value / total : 0,
      };
    }),
  };
}

export function buildStockHealth(products, lowStock) {
  const total = Math.max(0, Math.trunc(Number(products)) || 0);
  // Low stock can never exceed the catalog; clamp so the donut stays valid.
  const low = Math.min(Math.max(0, Math.trunc(Number(lowStock)) || 0), total);
  const healthy = total - low;
  return {
    total,
    low,
    healthy,
    healthyShare: total > 0 ? healthy / total : 0,
  };
}

// Axis labels must fit a fixed-width category axis, so long product names are
// truncated for the chart while the full name stays available for tooltips.
const NAME_LIMIT = 18;

const truncate = (value, limit) =>
  value.length > limit ? `${value.slice(0, limit - 1).trimEnd()}…` : value;

export function buildTopProductsBars(products) {
  return (Array.isArray(products) ? products : []).map((product) => {
    const fullName = String(product?.name ?? "").trim() || "Unnamed product";
    return {
      key: `${product?.sku ?? ""}:${fullName}`,
      name: truncate(fullName, NAME_LIMIT),
      fullName,
      sku: String(product?.sku ?? "").trim(),
      sold: Math.max(0, Math.trunc(Number(product?.sold)) || 0),
      revenue: Number(product?.revenue) || 0,
    };
  });
}
