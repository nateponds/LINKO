import { Router } from "express";
import { getPool, query } from "../db.js";
import { asClientError, createHttpError } from "../lib/httpErrors.js";
import { notifyBusiness } from "../services/notify.js";
import { buildPaginatedResponse, parsePaginationQuery } from "../services/pagination.js";

// Issue #93: read-only product moderation list + restore. Lives in its own
// module so the management-console router stops growing. Mounted from
// routes/admin.js, so every route inherits the requireAuth +
// requireGlobalRole("platform_admin") guards from app.js — no active-business
// resolution here (platform_admins hold no memberships, migration 027).

const router = Router();

// product_id is a positive-integer SERIAL (32-bit INT4). Reject anything else
// — including values beyond the INT4 range, which would surface as a PG 22003
// 500 — so a bad :id becomes a clean 404 instead. The digit-only test also
// rejects Number()-coercible spellings like "1e5" or "0x10".
function parsePositiveId(rawId, label) {
  if (typeof rawId !== "string" || !/^[1-9]\d*$/.test(rawId) || Number(rawId) > 2147483647) {
    throw createHttpError(404, `${label} ${rawId} not found`);
  }
  return Number(rawId);
}

// GET /api/admin/products?page=&limit=&q=
// Moderation queue: active products plus administratively hidden ones.
// Owner-deleted rows (is_active = FALSE AND removed_at IS NULL) never appear —
// only takedowns (removed_at set) are reversible moderation state.
router.get("/products", async (req, res, next) => {
  try {
    const { page, limit, offset, q } = parsePaginationQuery(req.query);
    const conditions = ["(p.is_active = TRUE OR p.removed_at IS NOT NULL)"];
    const params = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(
        `(p.product_name ILIKE $${params.length} OR b.business_name ILIKE $${params.length})`,
      );
    }
    const where = `WHERE ${conditions.join(" AND ")}`;

    const { rows } = await query(
      `SELECT p.product_id, p.business_id, b.business_name, p.product_name, p.sku,
              p.unit_price::text AS unit_price, p.stock_quantity, p.image_url,
              p.is_active, p.removed_at, p.removal_reason, p.removed_by,
              u.full_name AS removed_by_name,
              (p.removed_at IS NOT NULL) AS is_hidden
         FROM products p
         JOIN businesses b ON b.business_id = p.business_id
         LEFT JOIN users u ON u.user_id = p.removed_by
         ${where}
         ORDER BY p.is_active DESC, p.product_name ASC, p.product_id ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      params.length ? [...params, limit, offset] : [limit, offset],
    );
    const { rows: countRows } = await query(
      `SELECT COUNT(*)::int AS total_items
         FROM products p
         JOIN businesses b ON b.business_id = p.business_id
         ${where}`,
      params,
    );

    res.json(buildPaginatedResponse(rows, { page, limit }, countRows[0].total_items));
  } catch (error) {
    next(asClientError(error));
  }
});

// POST /api/admin/products/:id/restore — reverse an administrative takedown.
// Only currently hidden rows (removed_at set) restore; owner-deleted products
// stay gone. removed_by/removal_reason are retained as historical audit,
// matching the owner relist semantics in routes/products.js.
router.post("/products/:id/restore", async (req, res, next) => {
  let client;
  try {
    // Validate before borrowing a pool client so a bad :id never opens (and
    // then rolls back) a transaction that never started.
    const productId = parsePositiveId(req.params.id, "Product");
    client = await getPool().connect();
    await client.query("BEGIN");
    const { rows } = await client.query(
      `UPDATE products SET is_active = TRUE, removed_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE product_id = $1 AND removed_at IS NOT NULL
        RETURNING product_id, business_id, product_name, is_active`,
      [productId],
    );
    if (!rows.length) throw createHttpError(404, `Product ${productId} not found`);
    await notifyBusiness(client, rows[0].business_id, "Product restored",
      `${rows[0].product_name} was restored by an administrator and is visible again.`, "success");
    await client.query("COMMIT");
    res.json({ ...rows[0], is_hidden: false });
  } catch (error) {
    await client?.query("ROLLBACK").catch(() => {});
    // Restoring can collide with the active-SKU partial unique index
    // (migration 005) when another product took the SKU while this one was
    // hidden — surface it as an actionable conflict, not a 500.
    if (error.code === "23505") {
      next(createHttpError(409, "Another active product already uses this SKU. The wholesaler must change the conflicting product's SKU before this listing can be restored."));
    } else {
      next(asClientError(error));
    }
  } finally {
    client?.release();
  }
});

export default router;
