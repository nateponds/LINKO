import { Router } from "express";
import { query } from "../../db.js";
import { requireAnyRole, requireAuth } from "../../middleware/auth.js";
import {
  asClientError,
  createHttpError,
  PLATFORM_ADMIN_ROLES,
  SERVICE_TIER_READ_ROLES,
} from "./shared.js";

const router = Router();

const TIER_COLUMNS = `tier_id, tier_name, base_fee::float8, base_rate_per_kg::float8,
       rate_per_km::float8, estimated_days`;

// Returns the normalized tier fields, or throws a 400 describing the first problem.
function parseTierBody(body) {
  const {
    tier_name,
    base_fee,
    base_rate_per_kg,
    rate_per_km,
    estimated_days,
  } = body ?? {};

  if (!tier_name || typeof tier_name !== "string" || !tier_name.trim()) {
    throw createHttpError(400, "tier_name is required");
  }
  if (tier_name.trim().length > 50) {
    throw createHttpError(400, "tier_name must be 50 characters or fewer");
  }

  const fees = [base_fee, base_rate_per_kg, rate_per_km].map((v) =>
    v === "" || v === null || v === undefined ? Number.NaN : Number(v),
  );
  if (fees.some((v) => Number.isNaN(v) || v < 0)) {
    throw createHttpError(
      400,
      "base_fee, base_rate_per_kg, and rate_per_km must be numbers >= 0",
    );
  }

  const days = Number(estimated_days);
  if (!Number.isInteger(days) || days < 1) {
    throw createHttpError(400, "estimated_days must be an integer >= 1");
  }

  return [tier_name.trim(), fees[0], fees[1], fees[2], days];
}

function asTierError(error) {
  if (error?.code === "23505") {
    return createHttpError(409, "A service tier with this name already exists");
  }
  return asClientError(error);
}

router.get(
  "/service-tiers",
  requireAuth,
  requireAnyRole(SERVICE_TIER_READ_ROLES),
  async (_req, res) => {
    const { rows } = await query(
      `SELECT ${TIER_COLUMNS} FROM service_tiers ORDER BY tier_id`,
    );

    res.json(rows);
  },
);

router.post(
  "/service-tiers",
  requireAuth,
  requireAnyRole(PLATFORM_ADMIN_ROLES),
  async (req, res, next) => {
    try {
      const values = parseTierBody(req.body);
      const { rows } = await query(
        `INSERT INTO service_tiers
                (tier_name, base_fee, base_rate_per_kg, rate_per_km, estimated_days)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${TIER_COLUMNS}`,
        values,
      );

      res.status(201).json(rows[0]);
    } catch (error) {
      next(asTierError(error));
    }
  },
);

router.put(
  "/service-tiers/:id",
  requireAuth,
  requireAnyRole(PLATFORM_ADMIN_ROLES),
  async (req, res, next) => {
    try {
      const values = parseTierBody(req.body);
      const { rows } = await query(
        `UPDATE service_tiers
            SET tier_name = $1, base_fee = $2, base_rate_per_kg = $3,
                rate_per_km = $4, estimated_days = $5
          WHERE tier_id = $6
          RETURNING ${TIER_COLUMNS}`,
        [...values, Number(req.params.id)],
      );

      if (!rows.length) {
        return next(createHttpError(404, "Service tier not found"));
      }

      res.json(rows[0]);
    } catch (error) {
      next(asTierError(error));
    }
  },
);

// Hard delete, allowed only for a tier no order or parcel uses and never for
// the last tier (checkout needs at least one).
router.delete(
  "/service-tiers/:id",
  requireAuth,
  requireAnyRole(PLATFORM_ADMIN_ROLES),
  async (req, res, next) => {
    const tierId = Number(req.params.id);
    if (!Number.isInteger(tierId) || tierId < 1) {
      return next(createHttpError(404, "Service tier not found"));
    }

    try {
      const { rows } = await query(
        `SELECT (SELECT COUNT(*) FROM service_tiers)::int AS tier_count,
                (SELECT COUNT(*) FROM orders WHERE tier_id = $1)::int AS order_count,
                (SELECT COUNT(*) FROM parcels WHERE tier_id = $1)::int AS parcel_count,
                EXISTS (SELECT 1 FROM service_tiers WHERE tier_id = $1) AS found`,
        [tierId],
      );
      const usage = rows[0];

      if (!usage.found) {
        return next(createHttpError(404, "Service tier not found"));
      }
      if (usage.order_count > 0 || usage.parcel_count > 0) {
        return next(
          createHttpError(
            409,
            "This service tier is used by existing orders or parcels and cannot be deleted",
          ),
        );
      }
      if (usage.tier_count <= 1) {
        return next(
          createHttpError(409, "At least one service tier must remain"),
        );
      }

      await query("DELETE FROM service_tiers WHERE tier_id = $1", [tierId]);
      res.status(204).end();
    } catch (error) {
      // A booking racing this delete still hits the FK RESTRICT.
      if (error?.code === "23503") {
        return next(
          createHttpError(
            409,
            "This service tier is used by existing orders or parcels and cannot be deleted",
          ),
        );
      }
      next(asClientError(error));
    }
  },
);

export default router;
