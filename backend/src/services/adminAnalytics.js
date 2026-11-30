import { query } from "../db.js";
import { manilaDaySql } from "../lib/calendarDates.js";
import { createHttpError } from "../lib/httpErrors.js";

// GET /api/admin/analytics?period=7d|30d|90d (issue #78). Platform-wide
// aggregates only: business KPIs, a per-status order breakdown, gross
// placed-order value, and a zero-filled daily trend. No order, buyer,
// product, or unit-price detail ever crosses the wire - there is no
// confidentiality-safe admin order list.

// Supported periods. Days always include today, so "7d" covers today plus
// the six previous days on the Philippine business calendar.
export const ANALYTICS_PERIODS = { "7d": 7, "30d": 30, "90d": 90 };
export const DEFAULT_ANALYTICS_PERIOD = "30d";

// Current order status vocabulary (orders_status_check in schema.sql,
// 'returned' added in migration 013).
export const ORDER_STATUS_KEYS = [
  "pending",
  "accepted",
  "preparing",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
];

// rawPeriod has already been singleton-validated by the route; this only
// resolves the default and rejects unknown values.
export function resolveAnalyticsPeriod(rawPeriod) {
  if (rawPeriod === undefined) return DEFAULT_ANALYTICS_PERIOD;
  if (typeof rawPeriod !== "string" || !Object.hasOwn(ANALYTICS_PERIODS, rawPeriod)) {
    throw createHttpError(400, "period must be 7d, 30d, or 90d");
  }
  return rawPeriod;
}

// The business calendar is fixed to Philippine time (no DST). The DB session
// runs in UTC on Supabase, so CURRENT_DATE would lag a day from 00:00-08:00
// PHT; every cohort is bucketed by its Manila calendar date instead.
const MANILA_TODAY = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date";
const ORDER_MANILA_DAY = manilaDaySql("o.created_at");
const BUSINESS_MANILA_DAY = manilaDaySql("b.created_at");

// One order becomes ONE value before any SUM runs: the LATERAL collapses
// order_items to a single merchandise row per order, so the service-tier base
// fee is added exactly once per order, never once per item. This is gross
// placed-order value across all statuses, not net revenue - cancelled and
// returned orders still placed their value.
const ORDER_VALUE_FROM = `
  FROM orders o
  LEFT JOIN service_tiers st ON st.tier_id = o.tier_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(oi.quantity * oi.unit_price_snapshot), 0) AS merch
      FROM order_items oi
     WHERE oi.order_id = o.order_id
  ) item_totals`;
const PER_ORDER_VALUE = "(COALESCE(item_totals.merch, 0) + COALESCE(st.base_fee, 0))";

// Resolves the inclusive [from, to] Manila calendar window for a period.
// Both bounds are YYYY-MM-DD strings so they can be echoed to the client and
// reused verbatim as /api/admin/businesses drilldown params.
async function loadWindowBounds(days) {
  const { rows } = await query(
    `SELECT to_char(${MANILA_TODAY}, 'YYYY-MM-DD') AS to_date,
            to_char(${MANILA_TODAY} - ($1::int - 1), 'YYYY-MM-DD') AS from_date`,
    [days],
  );
  return { fromDate: rows[0].from_date, toDate: rows[0].to_date };
}

// Business KPIs are current all-time counts, except newInPeriod which counts
// businesses.created_at inside the window. pendingVerification is current
// state (is_verified = FALSE), not period-scoped.
function loadBusinessAggregates(fromDate, toDate) {
  return query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE b.business_type = 'buyer')::int AS buyers,
            COUNT(*) FILTER (WHERE b.business_type = 'wholesaler')::int AS wholesalers,
            COUNT(*) FILTER (WHERE b.business_type = 'logistics')::int AS logistics,
            COUNT(*) FILTER (WHERE b.is_verified = FALSE)::int AS pending_verification,
            COUNT(*) FILTER (WHERE ${BUSINESS_MANILA_DAY} BETWEEN $1::date AND $2::date)::int AS new_in_period
       FROM businesses b`,
    [fromDate, toDate],
  );
}

// Orders use the orders.created_at cohort with their CURRENT status, so an
// order that moves to a new state moves between KPIs without changing totals.
// Status literals are interpolated from the fixed ORDER_STATUS_KEYS constant,
// never user input (same pattern as dashboard.js bucket/label interpolation).
function loadOrderAggregates(fromDate, toDate) {
  const statusCounts = ORDER_STATUS_KEYS.map(
    (status) => `COUNT(*) FILTER (WHERE o.status = '${status}')::int AS ${status}`,
  ).join(",\n       ");
  return query(
    `SELECT COUNT(*)::int AS total,
       ${statusCounts},
            ROUND(COALESCE(SUM(${PER_ORDER_VALUE}), 0)::numeric, 2)::float8 AS gross_value
      ${ORDER_VALUE_FROM}
     WHERE ${ORDER_MANILA_DAY} BETWEEN $1::date AND $2::date`,
    [fromDate, toDate],
  );
}

// generate_series guarantees exactly N consecutive zero-filled daily buckets,
// and the daily subquery reuses the exact headline cohort/value expressions,
// so trend totals always reconcile with the headline order KPIs.
function loadOrderTrend(fromDate, toDate) {
  return query(
    `SELECT to_char(gs.day, 'YYYY-MM-DD') AS date,
            COALESCE(daily.orders, 0)::int AS orders,
            COALESCE(daily.value, 0)::float8 AS value
       FROM generate_series($1::date, $2::date, INTERVAL '1 day') AS gs(day)
       LEFT JOIN (
         SELECT ${ORDER_MANILA_DAY} AS day,
                COUNT(*)::int AS orders,
                ROUND(COALESCE(SUM(${PER_ORDER_VALUE}), 0)::numeric, 2)::float8 AS value
           ${ORDER_VALUE_FROM}
          WHERE ${ORDER_MANILA_DAY} BETWEEN $1::date AND $2::date
          GROUP BY 1
       ) daily ON daily.day = gs.day
      ORDER BY gs.day`,
    [fromDate, toDate],
  );
}

export async function loadAdminAnalytics(period) {
  const days = ANALYTICS_PERIODS[period];
  const { fromDate, toDate } = await loadWindowBounds(days);

  const [businessesRes, ordersRes, trendRes] = await Promise.all([
    loadBusinessAggregates(fromDate, toDate),
    loadOrderAggregates(fromDate, toDate),
    loadOrderTrend(fromDate, toDate),
  ]);

  const businesses = businessesRes.rows[0];
  const orders = ordersRes.rows[0];

  return {
    period,
    window: { from: fromDate, to: toDate },
    businesses: {
      total: businesses.total,
      buyers: businesses.buyers,
      wholesalers: businesses.wholesalers,
      logistics: businesses.logistics,
      pendingVerification: businesses.pending_verification,
      newInPeriod: businesses.new_in_period,
    },
    orders: {
      total: orders.total,
      byStatus: Object.fromEntries(
        ORDER_STATUS_KEYS.map((status) => [status, orders[status]]),
      ),
      grossPlacedOrderValue: orders.gross_value,
      trend: trendRes.rows.map((row) => ({
        date: row.date,
        orders: row.orders,
        value: row.value,
      })),
    },
  };
}
