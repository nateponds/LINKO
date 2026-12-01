// Pure transforms for the platform-admin analytics panel (issue #78).
// React- and recharts-free by design so colocated node tests can exercise
// them without a DOM.

export const ANALYTICS_PERIODS = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];
export const DEFAULT_PERIOD = "30d";
const PERIOD_VALUES = new Set(ANALYTICS_PERIODS.map((period) => period.value));

// Current order status vocabulary; mirrors the backend's ORDER_STATUS_KEYS
// (orders_status_check in schema.sql).
export const ORDER_STATUS_KEYS = [
  "pending",
  "accepted",
  "preparing",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
];

// URL params the /admin businesses list reads. They stay unprefixed so the
// analytics drilldowns can deep-link straight into the businesses section.
export const BUSINESS_FILTER_KEYS = ["type", "is_verified", "from", "to"];

const BUSINESS_TYPES = new Set([
  "buyer",
  "wholesaler",
  "individual",
  "msme",
  "corporation",
  "other",
  "logistics",
]);

// Select options for the Businesses Type filter (issue #85), derived from the
// same allowlist readBusinessFilters enforces so the control, the deep links,
// and the API filter can never drift.
export const BUSINESS_TYPE_OPTIONS = [...BUSINESS_TYPES].map((value) => ({
  value,
  label: businessTypeLabel(value),
}));

// Business types that never sell on the marketplace, so verification (a
// marketplace trust signal) is meaningless for them (issue #85).
const NON_MARKETPLACE_BUSINESS_TYPES = new Set(["other", "logistics"]);

export function canToggleBusinessVerification(business) {
  return !NON_MARKETPLACE_BUSINESS_TYPES.has(business?.business_type);
}

function toCount(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
}

function toMoney(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

// Normalizes whatever the API returned into the shape the panel renders:
// non-negative counts, a full seven-key byStatus map, and a trend array.
// Anything missing or malformed falls back to zero/empty so one bad field
// cannot crash the page.
export function normalizeAnalytics(payload) {
  const businesses = payload?.businesses ?? {};
  const orders = payload?.orders ?? {};
  const byStatusInput = orders.byStatus ?? {};
  const window = payload?.window ?? {};
  return {
    period: PERIOD_VALUES.has(payload?.period) ? payload.period : DEFAULT_PERIOD,
    window: {
      from: typeof window.from === "string" ? window.from : null,
      to: typeof window.to === "string" ? window.to : null,
    },
    businesses: {
      total: toCount(businesses.total),
      buyers: toCount(businesses.buyers),
      wholesalers: toCount(businesses.wholesalers),
      logistics: toCount(businesses.logistics),
      pendingVerification: toCount(businesses.pendingVerification),
      newInPeriod: toCount(businesses.newInPeriod),
    },
    orders: {
      total: toCount(orders.total),
      byStatus: Object.fromEntries(
        ORDER_STATUS_KEYS.map((status) => [status, toCount(byStatusInput[status])]),
      ),
      grossPlacedOrderValue: toMoney(orders.grossPlacedOrderValue),
      trend: normalizeTrend(orders.trend),
    },
  };
}

function normalizeTrend(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row, index) => ({
    date: typeof row?.date === "string" ? row.date : String(index),
    orders: toCount(row?.orders),
    value: toMoney(row?.value),
  }));
}

// Chart points for the daily order-volume trend. Labels are built from the
// YYYY-MM-DD strings with UTC pinning so no browser timezone can shift a day.
export function buildTrendPoints(trend) {
  return (Array.isArray(trend) ? trend : []).map((row) => ({
    ...row,
    label: formatTrendLabel(row.date),
  }));
}

export function formatTrendLabel(date) {
  const match = typeof date === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  if (!match) return "";
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return utc.toLocaleDateString("en-PH", { timeZone: "UTC", month: "short", day: "numeric" });
}

// One drilldown link per business KPI. Each href points at the /admin
// businesses section with exactly the filter that reproduces the KPI's
// cohort: type drilldowns for the type counts, is_verified=false for pending
// verification (current state), and the analytics window bounds for new
// businesses. Order KPIs intentionally get no link - there is no
// confidentiality-safe admin order list.
export function buildBusinessDrilldowns(analytics, basePath = "/admin") {
  const businesses = analytics?.businesses ?? {};
  const window = analytics?.window ?? {};
  const drilldowns = [
    { key: "total", label: "Businesses listed", value: businesses.total, filters: {} },
    { key: "buyers", label: "Buyer businesses", value: businesses.buyers, filters: { type: "buyer" } },
    { key: "wholesalers", label: "Wholesaler businesses", value: businesses.wholesalers, filters: { type: "wholesaler" } },
    { key: "logistics", label: "Logistics businesses", value: businesses.logistics, filters: { type: "logistics" } },
    { key: "pendingVerification", label: "Pending verification", value: businesses.pendingVerification, filters: { is_verified: "false" } },
    { key: "newInPeriod", label: "New in period", value: businesses.newInPeriod, filters: { from: window.from, to: window.to } },
  ];
  return drilldowns.map(({ key, label, value, filters }) => ({
    key,
    label,
    value: toCount(value),
    href: buildBusinessesHref(basePath, filters),
  }));
}

export function buildBusinessesHref(basePath, filters) {
  const params = new URLSearchParams();
  for (const key of BUSINESS_FILTER_KEYS) {
    const value = filters?.[key];
    if (value) params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value) {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Normalizes the businesses-section URL filters. Unknown or malformed values
// are dropped rather than forwarded, so a crafted deep link can never reach
// the API with params it would reject. A reversed from/to window is dropped
// wholesale: the API 400s reversed ranges, and half a window is meaningless.
export function readBusinessFilters(search) {
  const params = new URLSearchParams(
    typeof search === "string" ? search.replace(/^\?/, "") : search,
  );
  const type = params.get("type");
  const isVerified = params.get("is_verified");
  const from = params.get("from");
  const to = params.get("to");
  const fromDate = from && isValidDate(from) ? from : undefined;
  const toDate = to && isValidDate(to) ? to : undefined;
  return {
    type: type && BUSINESS_TYPES.has(type) ? type : undefined,
    is_verified:
      isVerified === "true" || isVerified === "false" ? isVerified : undefined,
    from: fromDate !== undefined && toDate !== undefined && fromDate > toDate
      ? undefined
      : fromDate,
    to: fromDate !== undefined && toDate !== undefined && fromDate > toDate
      ? undefined
      : toDate,
  };
}

export function businessTypeLabel(type) {
  if (typeof type !== "string" || !type) return "";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

// Chips describing the businesses filters currently applied, in stable order,
// each with the filter keys its remove button clears.
export function businessFilterChips(filters) {
  const chips = [];
  if (filters?.type) {
    chips.push({
      key: "type",
      label: `Type: ${businessTypeLabel(filters.type)}`,
      clears: ["type"],
    });
  }
  if (filters?.is_verified) {
    chips.push({
      key: "is_verified",
      label: filters.is_verified === "false" ? "Pending verification" : "Verified",
      clears: ["is_verified"],
    });
  }
  if (filters?.from || filters?.to) {
    chips.push({
      key: "created",
      label: `Created: ${filters.from ?? "any"} to ${filters.to ?? "any"}`,
      clears: ["from", "to"],
    });
  }
  return chips;
}
