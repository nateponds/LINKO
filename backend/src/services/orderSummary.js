import { createHttpError } from "../lib/httpErrors.js";
import { manilaDaySql } from "../lib/calendarDates.js";
import { query } from "../db.js";

// Buyer spending summary (issue #92): eligible order value, order count, and
// top wholesaler for the caller's ACTIVE buyer business over a fixed window.
// Mirrors ORDER_BASE_SELECT's total formula (SUM(quantity * unit_price_snapshot)
// + per-order base_fee) so summary numbers reconcile with the /orders list.

export const SPEND_SUMMARY_PERIODS = ["30d", "all"];

// Cancellations and returns are not spend: neither party traded value on them.
export const SPEND_SUMMARY_EXCLUDED_STATUSES = ["cancelled", "returned"];

export function readSpendSummaryPeriod(raw) {
  if (raw === undefined) return "30d";
  if (typeof raw !== "string" || !SPEND_SUMMARY_PERIODS.includes(raw)) {
    throw createHttpError(400, "period must be 30d or all");
  }
  return raw;
}

// Today's calendar date in Manila (en-CA renders YYYY-MM-DD), matching how the
// SQL window converts o.created_at to a Manila day.
export function manilaTodayIso(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function subtractIsoDays(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
}

// 30d = the last 30 Manila calendar days including today; all = unbounded.
export function spendSummaryWindow(period, now = new Date()) {
  if (period === "all") return null;
  const to = manilaTodayIso(now);
  return { from: subtractIsoDays(to, 29), to };
}

// Builds the summary query. A per-order derived table keeps base_fee counted
// once per order; joining items directly would multiply the fee by item count.
export function buildSpendSummarySql({ buyerBusinessId, windowFrom }) {
  // The SQL filter binds the exported constant so the excluded_statuses
  // payload can never drift from what the query actually excludes.
  const params = [buyerBusinessId, SPEND_SUMMARY_EXCLUDED_STATUSES];
  let windowSql = "";
  if (windowFrom) {
    params.push(windowFrom);
    windowSql = `AND ${manilaDaySql("o.created_at")} >= $${params.length}::date`;
  }

  const sql = `
    WITH eligible_orders AS (
      SELECT o.order_id,
             o.wholesaler_business_id,
             (COALESCE(SUM(oi.quantity * oi.unit_price_snapshot), 0)
              + COALESCE(MAX(st.base_fee), 0))::numeric AS order_total
        FROM orders o
        LEFT JOIN service_tiers st ON st.tier_id = o.tier_id
        LEFT JOIN order_items oi ON oi.order_id = o.order_id
       WHERE o.buyer_business_id = $1
         AND o.status <> ALL($2::text[])
         ${windowSql}
       GROUP BY o.order_id, o.wholesaler_business_id
    ),
    totals AS (
      -- 0.00 (not 0) keeps the empty-window total at the same 2-decimal
      -- scale as non-empty windows and the /orders list totals.
      SELECT COALESCE(SUM(order_total), 0.00)::text AS total_spend,
             COUNT(*)::int AS order_count
        FROM eligible_orders
    ),
    top_wholesaler AS (
      SELECT e.wholesaler_business_id AS business_id,
             w.business_name,
             SUM(e.order_total)::text AS total_spend
        FROM eligible_orders e
        JOIN businesses w ON w.business_id = e.wholesaler_business_id
       GROUP BY e.wholesaler_business_id, w.business_name
       ORDER BY SUM(e.order_total) DESC, w.business_name ASC
       LIMIT 1
    )
    SELECT t.total_spend,
           t.order_count,
           tw.business_id AS top_business_id,
           tw.business_name AS top_business_name,
           tw.total_spend AS top_total_spend
      FROM totals t
      LEFT JOIN top_wholesaler tw ON TRUE`;

  return { sql, params };
}

export function shapeSpendSummary(row, { period, window }) {
  return {
    period,
    window,
    total_spend: row?.total_spend ?? "0.00",
    order_count: Number(row?.order_count ?? 0),
    top_wholesaler: row?.top_business_id
      ? {
          business_id: row.top_business_id,
          business_name: row.top_business_name,
          total_spend: row.top_total_spend ?? "0.00",
        }
      : null,
    excluded_statuses: [...SPEND_SUMMARY_EXCLUDED_STATUSES],
  };
}

export async function fetchBuyerSpendSummary(buyerBusinessId, period, client = { query }) {
  const window = spendSummaryWindow(period);
  const { sql, params } = buildSpendSummarySql({
    buyerBusinessId,
    windowFrom: window?.from ?? null,
  });
  const { rows } = await client.query(sql, params);
  return shapeSpendSummary(rows[0], { period, window });
}
