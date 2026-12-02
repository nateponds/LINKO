import { Router } from "express";
import { getPool, query } from "../db.js";
import {
  asClientError,
  createHttpError,
  readSingletonQueryString,
} from "../lib/httpErrors.js";
import { manilaDaySql, parseCalendarDate } from "../lib/calendarDates.js";
import { notifyBusiness } from "../services/notify.js";
import { hashPassword } from "../auth/passwords.js";
import { buildPaginatedResponse, parsePaginationQuery } from "../services/pagination.js";
import { LATEST_PARCEL_LOG_SQL } from "../services/trackingLogs.js";
import adminAnalyticsRouter from "./adminAnalytics.js";
import adminProductsRouter from "./adminProducts.js";

const router = Router();

// Every route in here is platform-admin only. app.js mounts the router behind
// requireAuth + requireGlobalRole("platform_admin"), so handlers can assume
// req.auth.user.global_role === "platform_admin".

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

// user_id / business_id are positive-integer SERIALs (32-bit INT4). Reject
// anything else — including values beyond the INT4 range, which would surface
// as a PG 22003 500 — so a bad :id becomes a clean 404 instead.
function parsePositiveId(rawId, label) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) {
    throw createHttpError(404, `${label} ${rawId} not found`);
  }
  return id;
}

// Privileged account kinds the admin can mint. buyer/wholesaler self-register
// through /api/auth/register, so they are intentionally excluded here.
const PRIVILEGED_KINDS = new Set(["logistics_coordinator", "courier", "platform_admin"]);

// Business drilldown filter values (issue #78). Mirror of the businesses
// business_type check constraint (schema.sql; 'logistics' added in 022) so
// analytics drilldowns and this list always agree on what a type value is.
const BUSINESS_TYPES = new Set([
  "buyer", "wholesaler", "individual", "msme", "corporation", "other", "logistics",
]);

const OPEN_ORDER_STATUSES = ["pending", "accepted", "preparing", "shipped"];
const TERMINAL_PARCEL_STATUSES = ["Delivered", "Returned", "Cancelled"];
const LOW_STOCK_MIN = 1;
const LOW_STOCK_MAX = 10;

function countsByStatus(rows, statuses) {
  const counts = Object.fromEntries(statuses.map((status) => [status, 0]));
  for (const row of rows) {
    if (Object.hasOwn(counts, row.status)) counts[row.status] = row.count;
  }
  return counts;
}

// GET /api/admin/operations - read-only platform snapshot for the admin strip.
// Open orders are non-terminal marketplace statuses. A parcel needs assignment
// when its latest scan is not terminal and has no courier or no branch.
// Low stock matches the inventory filter (active products, quantity 1–10).
router.get("/operations", async (_req, res, next) => {
  try {
    const [ordersRes, parcelsRes, stockRes, couriersRes] = await Promise.all([
      query(
        `SELECT status, COUNT(*)::int AS count
           FROM orders
          WHERE status = ANY($1::text[])
          GROUP BY status`,
        [OPEN_ORDER_STATUSES],
      ),
      query(
        `SELECT COUNT(*)::int AS needs_assignment
           FROM parcels p
           ${LATEST_PARCEL_LOG_SQL}
          WHERE (latest.status_update IS NULL
                 OR latest.status_update <> ALL($1::text[]))
            AND (latest.courier_id IS NULL OR latest.branch_id IS NULL)`,
        [TERMINAL_PARCEL_STATUSES],
      ),
      query(
        `SELECT COUNT(*)::int AS low_stock
           FROM products
          WHERE is_active = TRUE
            AND stock_quantity BETWEEN $1 AND $2`,
        [LOW_STOCK_MIN, LOW_STOCK_MAX],
      ),
      query(
        `SELECT COUNT(*)::int AS active_couriers
           FROM couriers
          WHERE is_active = $1`,
        [true],
      ),
    ]);

    const openOrders = countsByStatus(ordersRes.rows, OPEN_ORDER_STATUSES);
    res.json({
      openOrders,
      unassignedOrBranchlessParcels: parcelsRes.rows[0].needs_assignment,
      lowStockProducts: stockRes.rows[0].low_stock,
      activeCouriers: couriersRes.rows[0].active_couriers,
    });
  } catch (error) {
    next(asClientError(error));
  }
});

// GET /api/admin/parcel-outcomes?from&to - period-scoped parcel outcome counts
// for the admin outcomes strip (issue #79 AC-1). The parcels table has no
// created_at, so "in period" is derived from tracking_logs scans: the cohort is
// parcels BOOKED in the period (their earliest scan), and Returned / Delivery
// Failed count the cohort parcels whose latest status is that outcome.
// Omitting both params means all time (every parcel).
router.get("/parcel-outcomes", async (req, res, next) => {
  try {
    const from = readSingletonQueryString(req.query.from, "from");
    const to = readSingletonQueryString(req.query.to, "to");
    const parseDate = (value, label) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) {
        throw createHttpError(400, `${label} must be a valid ISO date`);
      }
      return date.toISOString();
    };
    const fromDate = from !== undefined ? parseDate(from, "from") : null;
    const toDate = to !== undefined ? parseDate(to, "to") : null;
    if (fromDate && toDate && fromDate > toDate) {
      throw createHttpError(400, "from must not be later than to");
    }

    // One cohort feeds all three counts so the return rate (returned / total)
    // is a true share of the same parcels: parcels BOOKED in the period
    // (earliest scan), classified by their current (latest) status.
    const params = [];
    const bookedConditions = [];
    if (fromDate) {
      params.push(fromDate);
      bookedConditions.push(`booked.booked_at >= $${params.length}`);
    }
    if (toDate) {
      params.push(toDate);
      bookedConditions.push(`booked.booked_at <= $${params.length}`);
    }
    const bookedWhere = bookedConditions.length
      ? `WHERE ${bookedConditions.join(" AND ")}`
      : "";

    const { rows } = await query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE latest.status_update = 'Returned')::int AS returned,
              COUNT(*) FILTER (WHERE latest.status_update = 'Delivery Failed')::int AS delivery_failed
         FROM parcels p
         LEFT JOIN (
           SELECT parcel_id, MIN(scanned_at) AS booked_at
             FROM tracking_logs
            GROUP BY parcel_id
         ) booked ON booked.parcel_id = p.parcel_id
         ${LATEST_PARCEL_LOG_SQL}
         ${bookedWhere}`,
      params,
    );
    res.json({
      total: rows[0].total,
      returned: rows[0].returned,
      deliveryFailed: rows[0].delivery_failed,
    });
  } catch (error) {
    next(asClientError(error));
  }
});

// GET /api/admin/users
// All users with their aggregated memberships. Newest first. Optional filters:
// q (name/email/business/role) and is_active=true|false (issue #85).
router.get("/users", async (req, res, next) => {
  try {
    const { page, limit, offset, q } = parsePaginationQuery(req.query);
    const isActive = readSingletonQueryString(req.query.is_active, "is_active");
    if (isActive !== undefined && isActive !== "true" && isActive !== "false") {
      throw createHttpError(400, "is_active must be true or false");
    }
    const params = [];
    const conditions = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(`(
        u.full_name ILIKE $${params.length}
        OR u.email ILIKE $${params.length}
        OR EXISTS (
          SELECT 1
            FROM business_memberships search_bm
            JOIN businesses search_b ON search_b.business_id = search_bm.business_id
           WHERE search_bm.user_id = u.user_id
             AND (search_b.business_name ILIKE $${params.length} OR search_bm.role ILIKE $${params.length})
        )
      )`);
    }
    // Added after q so the count and page queries below always apply the
    // identical condition set (users.is_active, migration 011).
    if (isActive !== undefined) {
      params.push(isActive === "true");
      conditions.push(`u.is_active = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const countResult = await query(
      `SELECT COUNT(*)::int AS total_items FROM users u ${where}`,
      params,
    );
    const { rows } = await query(
      `SELECT
         u.user_id,
         u.full_name,
         u.email,
         u.global_role,
         u.is_active,
         u.created_at,
         COALESCE(
           json_agg(
             json_build_object(
               'business_id', b.business_id,
               'business_name', b.business_name,
               'role', bm.role
             )
             ORDER BY b.business_id, bm.role
           ) FILTER (WHERE bm.membership_id IS NOT NULL),
           '[]'::json
         ) AS memberships,
         (SELECT json_build_object(
            'courier_id', cp.courier_id,
            'is_active', cp.is_active,
            'phone_number', cp.phone_number,
            'vehicle_type', cp.vehicle_type,
            'assigned_branch_id', cp.assigned_branch_id
          )
            FROM couriers cp
           WHERE cp.user_id = u.user_id
           ORDER BY cp.is_active DESC, cp.courier_id DESC
           LIMIT 1) AS courier_profile
       FROM users u
       LEFT JOIN business_memberships bm ON bm.user_id = u.user_id
       LEFT JOIN businesses b ON b.business_id = bm.business_id
       ${where}
       GROUP BY u.user_id
       ORDER BY u.created_at DESC, u.user_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );
    res.json(buildPaginatedResponse(rows, { page, limit }, countResult.rows[0].total_items));
  } catch (err) {
    next(asClientError(err));
  }
});

// The single org every courier belongs to. Couriers are staff of this one
// business, not businesses of their own, so the server resolves it rather than
// trusting a client business_id. Looked up by name because ids differ per
// environment (migration 022 seeds/renames it).
const CANONICAL_LOGISTICS_BUSINESS = "LINKO Logistics";

// POST /api/admin/users
// Create a privileged user. body: { full_name, email, password, kind, business_id? }
//   kind = platform_admin       -> users.global_role = 'platform_admin', no membership
//   kind = logistics_coordinator -> needs business_id, inserts a membership row
//   kind = courier               -> business_id ignored; membership lands on
//                                   CANONICAL_LOGISTICS_BUSINESS
router.post("/users", async (req, res, next) => {
  const fullName = typeof req.body?.full_name === "string" ? req.body.full_name.trim() : "";
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  const kind = typeof req.body?.kind === "string" ? req.body.kind.trim() : "";

  if (!fullName || !email || !password || !kind) {
    return next(createHttpError(400, "Missing required fields: full_name, email, password, kind"));
  }
  if (!PRIVILEGED_KINDS.has(kind)) {
    return next(
      createHttpError(400, "kind must be logistics_coordinator, courier, or platform_admin"),
    );
  }
  if (password.length < 8) {
    return next(createHttpError(400, "Password must be at least 8 characters long"));
  }

  const isAdminKind = kind === "platform_admin";
  const isCourier = kind === "courier";

  // Couriers resolve their business server-side (below); a client-sent
  // business_id is ignored, not rejected. Coordinators still choose one.
  let businessId = null;
  if (!isAdminKind && !isCourier) {
    businessId = Number(req.body?.business_id);
    if (!Number.isInteger(businessId) || businessId <= 0) {
      return next(createHttpError(400, "business_id is required for this kind"));
    }
  }

  // Optional courier logistics fields. Ignored for non-courier kinds. Trim empty
  // strings to null so the couriers row keeps NULLs rather than "".
  const phoneNumber =
    typeof req.body?.phone_number === "string" && req.body.phone_number.trim()
      ? req.body.phone_number.trim()
      : null;
  const vehicleType =
    typeof req.body?.vehicle_type === "string" && req.body.vehicle_type.trim()
      ? req.body.vehicle_type.trim()
      : null;
  let assignedBranchId = null;
  if (isCourier && req.body?.assigned_branch_id != null && req.body.assigned_branch_id !== "") {
    assignedBranchId = Number(req.body.assigned_branch_id);
    if (!Number.isInteger(assignedBranchId) || assignedBranchId <= 0) {
      return next(createHttpError(400, "assigned_branch_id must be a positive integer"));
    }
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existing = await client.query("SELECT 1 FROM users WHERE email = $1", [email]);
    if (existing.rowCount > 0) {
      throw createHttpError(409, "Email already registered");
    }

    const passwordHash = await hashPassword(password);
    const globalRole = isAdminKind ? "platform_admin" : null;

    const userResult = await client.query(
      `INSERT INTO users (username, email, full_name, password_hash, global_role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING user_id, full_name, email, global_role, is_active, created_at`,
      [email.slice(0, 50), email, fullName, passwordHash, globalRole],
    );
    const user = userResult.rows[0];

    if (!isAdminKind) {
      let membershipBusinessId = businessId;
      if (isCourier) {
        const canonical = await client.query(
          "SELECT business_id FROM businesses WHERE business_name = $1",
          [CANONICAL_LOGISTICS_BUSINESS],
        );
        if (canonical.rowCount === 0) {
          throw createHttpError(
            500,
            "canonical logistics business missing - run migration 022",
          );
        }
        membershipBusinessId = canonical.rows[0].business_id;
      }
      await client.query(
        "INSERT INTO business_memberships (user_id, business_id, role) VALUES ($1, $2, $3)",
        [user.user_id, membershipBusinessId, kind],
      );
    }

    // A courier login is useless without a linked couriers row: parcel
    // visibility and tracking scans resolve through couriers.user_id
    // (docs/API_CONTRACTS.md §3.6). This is the sole path that mints a courier
    // with both a login and logistics assignment.
    if (isCourier) {
      if (assignedBranchId !== null) {
        const branch = await client.query(
          "SELECT 1 FROM branches WHERE branch_id = $1 AND is_active",
          [assignedBranchId],
        );
        if (branch.rowCount === 0) {
          throw createHttpError(400, "assigned_branch_id must reference an active branch");
        }
      }
      await client.query(
        `INSERT INTO couriers (full_name, user_id, phone_number, vehicle_type, assigned_branch_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [fullName, user.user_id, phoneNumber, vehicleType, assignedBranchId],
      );
    }

    await client.query("COMMIT");
    return res.status(201).json({ ...user, memberships: [] });
  } catch (error) {
    await client.query("ROLLBACK");
    return next(asClientError(error));
  } finally {
    client.release();
  }
});

// PATCH /api/admin/users/:id
// body: { is_active }. Deactivating also deletes the user's live sessions so the
// change takes effect immediately.
router.patch("/users/:id", async (req, res, next) => {
  const client = await getPool().connect();
  try {
    const userId = parsePositiveId(req.params.id, "User");
    const isActive = req.body?.is_active;
    if (typeof isActive !== "boolean") {
      throw createHttpError(400, "is_active must be a boolean");
    }
    if (isActive === false && userId === req.auth.user.user_id) {
      throw createHttpError(400, "Platform admins cannot deactivate their own account.");
    }

    await client.query("BEGIN");
    // Serialize concurrent deactivations. Row locks alone cannot: two admins
    // deactivating each other lock different rows, both count 2 active admins,
    // and both commit to zero. The transaction-scoped advisory lock makes the
    // check-and-update atomic, so the second transaction re-reads the
    // post-commit state and is refused. Defense-in-depth: the self-check
    // above already blocks the common path.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('linko:admin-user-deactivate'))",
    );
    const locked = await client.query(
      `SELECT user_id, global_role FROM users WHERE user_id = $1 FOR UPDATE`,
      [userId],
    );
    if (locked.rows.length === 0) {
      throw createHttpError(404, `User ${userId} not found`);
    }
    if (
      isActive === false &&
      locked.rows[0].global_role === "platform_admin"
    ) {
      const { rows: adminRows } = await client.query(
        `SELECT COUNT(*)::int AS active_admins
           FROM users
          WHERE global_role = 'platform_admin' AND is_active`,
      );
      if (adminRows[0].active_admins <= 1) {
        throw createHttpError(
          400,
          "Cannot deactivate the last active platform administrator.",
        );
      }
    }

    const { rows } = await client.query(
      `UPDATE users SET is_active = $1 WHERE user_id = $2
       RETURNING user_id, full_name, email, global_role, is_active, created_at`,
      [isActive, userId],
    );

    if (isActive === false) {
      await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [userId]);
    }

    await client.query("COMMIT");
    res.json(rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    next(asClientError(err));
  } finally {
    client.release();
  }
});

// Reactivates a soft-deleted couriers row (or creates one) for a user the
// users list flags with a missing courier profile. Memberships are never
// touched here -- migration 022 already anchors courier memberships on the
// canonical LINKO Logistics business, and the uq_couriers_user_active partial
// unique index stays the single writer-side guard against duplicate profiles.
router.post("/users/:id/courier-profile", async (req, res, next) => {
  const userId = parsePositiveId(req.params.id, "User");
  const client = await getPool().connect();
  try {
    const body = req.body ?? {};
    const phoneNumber = typeof body.phone_number === "string" ? body.phone_number.trim() : "";
    const vehicleType = typeof body.vehicle_type === "string" ? body.vehicle_type.trim() : "";
    if (phoneNumber === "") {
      throw createHttpError(400, "phone_number is required");
    }
    if (vehicleType === "") {
      throw createHttpError(400, "vehicle_type is required");
    }
    // couriers.phone_number / vehicle_type are VARCHAR(20) / VARCHAR(30);
    // reject overlong values here so they fail with a field-specific 400
    // instead of a PG 22001 (string right truncation) 500.
    if (phoneNumber.length > 20) {
      throw createHttpError(400, "phone_number must be 20 characters or fewer");
    }
    if (vehicleType.length > 30) {
      throw createHttpError(400, "vehicle_type must be 30 characters or fewer");
    }
    const branchProvided =
      body.assigned_branch_id !== undefined && body.assigned_branch_id !== null;
    let assignedBranchId = null;
    if (branchProvided) {
      assignedBranchId = Number(body.assigned_branch_id);
      if (
        !Number.isInteger(assignedBranchId) ||
        assignedBranchId <= 0 ||
        assignedBranchId > 2147483647
      ) {
        throw createHttpError(400, "assigned_branch_id must be a positive integer");
      }
    }

    await client.query("BEGIN");
    const locked = await client.query(
      `SELECT u.user_id, u.full_name, u.is_active,
              EXISTS (
                SELECT 1 FROM business_memberships bm
                 WHERE bm.user_id = u.user_id AND bm.role = 'courier'
              ) AS has_courier_role
         FROM users u
        WHERE u.user_id = $1
        FOR UPDATE OF u`,
      [userId],
    );
    const user = locked.rows[0];
    if (!user) {
      throw createHttpError(404, `User ${userId} not found`);
    }
    if (!user.is_active || !user.has_courier_role) {
      throw createHttpError(
        400,
        "Courier profiles can only be saved for active users with the courier role.",
      );
    }
    if (branchProvided) {
      const branch = await client.query(
        "SELECT 1 FROM branches WHERE branch_id = $1 AND is_active",
        [assignedBranchId],
      );
      if (branch.rows.length === 0) {
        throw createHttpError(400, "assigned_branch_id must reference an active branch");
      }
    }

    // Prefer an active row, else the most recent one (same preference the
    // users list uses when surfacing courier_profile).
    const existing = await client.query(
      `SELECT courier_id, is_active FROM couriers WHERE user_id = $1
        ORDER BY is_active DESC, courier_id DESC
        LIMIT 1
        FOR UPDATE`,
      [userId],
    );

    let saved;
    if (existing.rows[0]?.is_active) {
      throw createHttpError(409, "This user already has an active courier profile.");
    }
    if (existing.rows[0]) {
      const { rows } = await client.query(
        `UPDATE couriers
            SET phone_number = $2, vehicle_type = $3,
                assigned_branch_id = $4, is_active = true
          WHERE courier_id = $1
          RETURNING courier_id, is_active, phone_number, vehicle_type, assigned_branch_id`,
        [existing.rows[0].courier_id, phoneNumber, vehicleType, assignedBranchId],
      );
      saved = rows[0];
    } else {
      const { rows } = await client.query(
        `INSERT INTO couriers (full_name, user_id, phone_number, vehicle_type, assigned_branch_id, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         RETURNING courier_id, is_active, phone_number, vehicle_type, assigned_branch_id`,
        [user.full_name, userId, phoneNumber, vehicleType, assignedBranchId],
      );
      saved = rows[0];
    }

    await client.query("COMMIT");
    res.json(saved);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err?.code === "23505") {
      // A concurrent request reactivated this user's profile first.
      next(createHttpError(409, "This user already has an active courier profile."));
    } else {
      next(asClientError(err));
    }
  } finally {
    client.release();
  }
});

// GET /api/admin/businesses
// All businesses with a summary of their member users. Drilldown filters
// (issue #78): type, is_verified, and the created_at Manila calendar window
// from/to. Each validated filter is added to `conditions` exactly once so the
// count and page queries below always agree.
router.get("/businesses", async (req, res, next) => {
  try {
    const { page, limit, offset, q } = parsePaginationQuery(req.query);
    const type = readSingletonQueryString(req.query.type, "type");
    if (type !== undefined && !BUSINESS_TYPES.has(type)) {
      throw createHttpError(400, "type must be a known business type");
    }
    const isVerified = readSingletonQueryString(req.query.is_verified, "is_verified");
    if (isVerified !== undefined && isVerified !== "true" && isVerified !== "false") {
      throw createHttpError(400, "is_verified must be true or false");
    }
    const from = readSingletonQueryString(req.query.from, "from");
    const to = readSingletonQueryString(req.query.to, "to");
    // Drilldown date bounds are calendar dates (YYYY-MM-DD), compared against
    // the Manila calendar day of businesses.created_at — the same coercion the
    // analytics endpoint uses for newInPeriod, so totals reconcile with KPIs.
    const fromDate = parseCalendarDate(from, "from");
    const toDate = parseCalendarDate(to, "to");
    if (fromDate && toDate && fromDate > toDate) {
      throw createHttpError(400, "from must not be later than to");
    }

    const params = [];
    const conditions = [];
    if (type) {
      params.push(type);
      conditions.push(`b.business_type = $${params.length}`);
    }
    if (isVerified !== undefined) {
      params.push(isVerified === "true");
      conditions.push(`b.is_verified = $${params.length}`);
    }
    if (fromDate) {
      params.push(fromDate);
      conditions.push(`${manilaDaySql("b.created_at")} >= $${params.length}::date`);
    }
    if (toDate) {
      params.push(toDate);
      conditions.push(`${manilaDaySql("b.created_at")} <= $${params.length}::date`);
    }
    if (q) {
      params.push(`%${q}%`);
      conditions.push(`(
        b.business_name ILIKE $${params.length}
        OR b.business_type ILIKE $${params.length}
        OR EXISTS (
          SELECT 1
            FROM business_memberships search_bm
            JOIN users search_u ON search_u.user_id = search_bm.user_id
           WHERE search_bm.business_id = b.business_id
             AND (search_u.full_name ILIKE $${params.length} OR search_u.email ILIKE $${params.length})
        )
      )`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const countResult = await query(
      `SELECT COUNT(*)::int AS total_items FROM businesses b ${where}`,
      params,
    );
    const { rows } = await query(
      `SELECT
         b.business_id,
         b.business_name,
         b.business_type,
         b.is_verified,
         b.created_at,
         COALESCE(
           json_agg(
             json_build_object(
               'user_id', u.user_id,
               'full_name', u.full_name,
               'email', u.email,
               'role', bm.role
             )
             ORDER BY u.user_id
           ) FILTER (WHERE bm.membership_id IS NOT NULL),
           '[]'::json
         ) AS members
       FROM businesses b
       LEFT JOIN business_memberships bm ON bm.business_id = b.business_id
       LEFT JOIN users u ON u.user_id = bm.user_id
       ${where}
       GROUP BY b.business_id
       ORDER BY b.created_at DESC, b.business_id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );
    res.json(buildPaginatedResponse(rows, { page, limit }, countResult.rows[0].total_items));
  } catch (err) {
    next(asClientError(err));
  }
});

// GET /api/admin/businesses/options?type=logistics
// Coordinator assignment needs every matching business, not a paginated table.
router.get("/businesses/options", async (req, res, next) => {
  try {
    const type = readSingletonQueryString(req.query.type, "type");
    if (type !== "logistics") {
      throw createHttpError(400, "type must be logistics");
    }
    const { rows } = await query(
      `SELECT business_id, business_name, business_type
         FROM businesses
        WHERE business_type = $1
        ORDER BY business_name ASC, business_id ASC`,
      [type],
    );
    res.json(rows);
  } catch (err) {
    next(asClientError(err));
  }
});

// PATCH /api/admin/businesses/:id
// body: { is_verified } toggle.
router.patch("/businesses/:id", async (req, res, next) => {
  try {
    const businessId = parsePositiveId(req.params.id, "Business");
    const isVerified = req.body?.is_verified;
    if (typeof isVerified !== "boolean") {
      throw createHttpError(400, "is_verified must be a boolean");
    }

    const { rows } = await query(
      `UPDATE businesses SET is_verified = $1 WHERE business_id = $2
       RETURNING business_id, business_name, business_type, is_verified, created_at`,
      [isVerified, businessId],
    );
    if (rows.length === 0) {
      throw createHttpError(404, `Business ${businessId} not found`);
    }

    res.json(rows[0]);
  } catch (err) {
    next(asClientError(err));
  }
});

router.post("/products/:id/takedown", async (req, res, next) => {
  const client = await getPool().connect();
  try {
    const productId = parsePositiveId(req.params.id, "Product");
    const reason = req.body?.reason;
    if (typeof reason !== "string" || !reason.trim()) throw createHttpError(400, "reason is required");
    await client.query("BEGIN");
    const { rows } = await client.query(
      `UPDATE products SET is_active = FALSE, removed_by = $2, removal_reason = $3,
                           removed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = $1 AND is_active = TRUE RETURNING product_id, business_id, product_name`,
      [productId, req.auth.user.user_id, reason.trim()],
    );
    if (!rows.length) throw createHttpError(404, `Product ${productId} not found`);
    await notifyBusiness(client, rows[0].business_id, "Product taken down",
      `${rows[0].product_name} was taken down: ${reason.trim()}`, "warning");
    await client.query("COMMIT");
    res.json(rows[0]);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(asClientError(error));
  } finally {
    client.release();
  }
});

// Issue #78: platform-wide analytics live in their own module so this
// management-console router stops growing. Same mount, so it inherits the
// requireAuth + requireGlobalRole("platform_admin") guards from app.js.
router.use(adminAnalyticsRouter);

// Issue #93: product moderation (list + restore) follows the same pattern.
router.use(adminProductsRouter);

export default router;
