import { Router } from "express";
import { query } from "../../db.js";
import { requireAnyRole, requireAuth } from "../../middleware/auth.js";
import {
  LATEST_PARCEL_LOG_SQL,
  LOGISTICS_OPS_ROLES,
  MANILA_TODAY_SQL,
  overdueInFlightClause,
  STUCK_SCAN_DAYS,
  STUCK_TRACKING_STATUSES,
  TERMINAL_TRACKING_STATUS_LIST,
} from "./shared.js";

const router = Router();
const DELIVERY_PERIOD_DAYS = 30;

router.get(
  "/logistics/decisions",
  requireAuth,
  requireAnyRole(LOGISTICS_OPS_ROLES),
  async (_req, res) => {
    // Scan timestamps are written in the database session's time zone.
    // Convert to the same Manila calendar used for the date-only ETA.
    const { rows: [row] } = await query(
      `SELECT COUNT(*) FILTER (
                WHERE (latest.status_update IS NULL
                       OR latest.status_update <> ALL($1::text[]))
                  AND latest.courier_id IS NULL
              )::int AS unassigned_parcels,
              COUNT(*) FILTER (
                WHERE latest.status_update = $2
                  AND latest.scanned_at < CURRENT_TIMESTAMP - make_interval(days => $3::int)
              )::int AS aging_pending_parcels,
              COUNT(*) FILTER (
                WHERE (latest.status_update IS NULL
                       OR latest.status_update <> ALL($1::text[]))
                  AND latest.courier_id IS NOT NULL
              )::int AS courier_active_load,
              COUNT(*) FILTER (
                WHERE latest.status_update = ANY($4::text[])
                  AND latest.scanned_at < CURRENT_TIMESTAMP - make_interval(days => $5::int)
              )::int AS stuck_parcels,
              COUNT(*) FILTER (WHERE delivery.in_period)::int AS completed_deliveries,
              COUNT(*) FILTER (
                WHERE delivery.in_period AND p.estimated_delivery_date IS NOT NULL
              )::int AS completed_with_eta,
              COUNT(*) FILTER (
                WHERE delivery.in_period AND scan.manila_date <= p.estimated_delivery_date
              )::int AS completed_on_time,
              COUNT(*) FILTER (WHERE ${overdueInFlightClause(1)})::int AS overdue_in_flight
         FROM parcels p
         ${LATEST_PARCEL_LOG_SQL}
         CROSS JOIN LATERAL (
           SELECT (latest.scanned_at AT TIME ZONE current_setting('TimeZone')
                   AT TIME ZONE 'Asia/Manila')::date AS manila_date
         ) scan
         CROSS JOIN LATERAL (
           SELECT latest.status_update = 'Delivered'
             AND latest.scanned_at <= LOCALTIMESTAMP
             AND scan.manila_date >= ${MANILA_TODAY_SQL} - ($6::int - 1) AS in_period
         ) delivery`,
      [TERMINAL_TRACKING_STATUS_LIST, "Order Created", 2, STUCK_TRACKING_STATUSES, STUCK_SCAN_DAYS, DELIVERY_PERIOD_DAYS],
    );

    res.json({
      unassignedParcels: row.unassigned_parcels,
      agingPendingParcels: row.aging_pending_parcels,
      courierActiveLoad: row.courier_active_load,
      stuckParcels: row.stuck_parcels,
      deliveryPerformance: {
        periodDays: DELIVERY_PERIOD_DAYS,
        completedDeliveries: row.completed_deliveries,
        completedWithEta: row.completed_with_eta,
        completedOnTime: row.completed_on_time,
        overdueInFlight: row.overdue_in_flight,
      },
    });
  },
);

export default router;
