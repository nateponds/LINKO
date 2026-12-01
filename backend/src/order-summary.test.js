import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import createApp from "./app.js";
import { manilaTodayIso, subtractIsoDays } from "./services/orderSummary.js";

// Focused suite for the buyer spending summary route (issue #92). DB-backed,
// so gated the same way as app.test.js.
const hasDb = Boolean(process.env.DATABASE_URL);

async function request(path, options) {
  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, resolve));

  const { port } = server.address();
  const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
  const setCookie = response.headers.get("set-cookie");
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;

  await new Promise((resolve) => server.close(resolve));

  return { body, status: response.status, setCookie };
}

async function loginAs(email, password = "Password123!") {
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  assert.equal(response.status, 200);
  assert.match(response.setCookie, /linko_session=/);

  return response.setCookie.split(";")[0];
}

test("orders summary rejects unauthenticated requests", async () => {
  const response = await request("/api/orders/summary");

  assert.equal(response.status, 401);
  assert.match(response.body.error.message, /authentication required/i);
});

test("orders summary refuses callers without a buyer membership", { skip: !hasDb }, async () => {
  const { createPool } = await import("./db.js");
  const pool = createPool();
  const suffix = Date.now();
  const wholesalerEmail = `spend-wholesaler-${suffix}@example.com`;
  let userId;
  let businessId;

  try {
    // Wholesaler-only account: passes the marketplace role gate but has no
    // buyer membership, so the route must refuse with its buyer-specific 403.
    const userRow = await pool.query(
      `INSERT INTO users (username, email, full_name, password_hash)
       SELECT $1, $1, 'Spend Wholesaler', password_hash
         FROM users WHERE email = 'admin@linko.test'
       RETURNING user_id`,
      [wholesalerEmail],
    );
    userId = userRow.rows[0].user_id;
    const businessRow = await pool.query(
      `INSERT INTO businesses (business_name, business_type)
       VALUES ($1, 'wholesaler') RETURNING business_id`,
      [`Spend Wholesaler ${suffix}`],
    );
    businessId = businessRow.rows[0].business_id;
    await pool.query(
      `INSERT INTO business_memberships (user_id, business_id, role) VALUES ($1, $2, 'wholesaler')`,
      [userId, businessId],
    );

    const cookie = await loginAs(wholesalerEmail);
    const wholesaler = await request("/api/orders/summary", { headers: { Cookie: cookie } });
    assert.equal(wholesaler.status, 403);
    assert.match(wholesaler.body.error.message, /buyer business/i);
  } finally {
    // Cleanup runs even when an assertion above fails, so failed runs do not
    // leak rows. Sessions go first so the users delete cannot FK-fail.
    if (userId) {
      await pool.query(`DELETE FROM auth_sessions WHERE user_id = $1`, [userId]);
    }
    if (businessId) {
      await pool.query(`DELETE FROM business_memberships WHERE business_id = $1`, [businessId]);
      await pool.query(`DELETE FROM businesses WHERE business_id = $1`, [businessId]);
    }
    if (userId) {
      await pool.query(`DELETE FROM users WHERE user_id = $1`, [userId]);
    }
    await pool.end();
  }

  // platform_admin holds no memberships (migration 027), so the role gate
  // itself refuses before any buyer lookup.
  const adminCookie = await loginAs("admin@linko.test");
  const admin = await request("/api/orders/summary", { headers: { Cookie: adminCookie } });
  assert.equal(admin.status, 403);
  assert.match(admin.body.error.message, /forbidden|buyer business/i);
});

test("orders summary validates the period parameter", { skip: !hasDb }, async () => {
  const cookie = await loginAs("buyer@linko.test");

  const invalid = await request("/api/orders/summary?period=nonsense", {
    headers: { Cookie: cookie },
  });
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.error.message, /period must be 30d or all/i);

  const blank = await request("/api/orders/summary?period=", { headers: { Cookie: cookie } });
  assert.equal(blank.status, 400);
  assert.match(blank.body.error.message, /period must be 30d or all/i);

  const repeated = await request("/api/orders/summary?period=30d&period=all", {
    headers: { Cookie: cookie },
  });
  assert.equal(repeated.status, 400);
  assert.match(repeated.body.error.message, /single string/i);
});

test("orders summary aggregates the active buyer's eligible orders", { skip: !hasDb }, async () => {
  const { createPool } = await import("./db.js");
  const pool = createPool();
  const suffix = Date.now();
  const buyerEmail = `spend-buyer-${suffix}@example.com`;
  const foreignEmail = `spend-foreign-${suffix}@example.com`;
  const created = { orders: [], products: [], businesses: [], users: [], tier: null };

  try {
    // Self-contained data so assertions hold regardless of seed contents: two
    // wholesalers with EQUAL 30-day spend (tie broken by business_name ASC),
    // excluded statuses, a window-boundary order, and a foreign buyer whose
    // orders must never leak into this summary.
    const buyerRow = await pool.query(
      `INSERT INTO users (username, email, full_name, password_hash)
       SELECT $1, $1, 'Spend Summary Buyer', password_hash
         FROM users WHERE email = 'admin@linko.test'
       RETURNING user_id`,
      [buyerEmail],
    );
    const foreignRow = await pool.query(
      `INSERT INTO users (username, email, full_name, password_hash)
       VALUES ($1, $1, 'Spend Foreign Buyer', 'x') RETURNING user_id`,
      [foreignEmail],
    );
    created.users = [buyerRow.rows[0].user_id, foreignRow.rows[0].user_id];

    const businessRows = await pool.query(
      `INSERT INTO businesses (business_name, business_type) VALUES
         ('AAA Summary Buyer', 'buyer'),
         ('AAA Summary Wholesaler', 'wholesaler'),
         ('BBB Summary Wholesaler', 'wholesaler'),
         ('ZZZ Foreign Buyer', 'buyer')
       RETURNING business_id, business_name, business_type`,
    );
    created.businesses = businessRows.rows.map((row) => row.business_id);
    const byName = Object.fromEntries(
      businessRows.rows.map((row) => [row.business_name, row.business_id]),
    );
    const buyerBusinessId = byName["AAA Summary Buyer"];
    const wholesalerOneId = byName["AAA Summary Wholesaler"];
    const wholesalerTwoId = byName["BBB Summary Wholesaler"];
    const foreignBusinessId = byName["ZZZ Foreign Buyer"];

    await pool.query(
      `INSERT INTO business_memberships (user_id, business_id, role) VALUES
         ($1, $2, 'buyer'),
         ($3, $4, 'buyer')`,
      [created.users[0], buyerBusinessId, created.users[1], foreignBusinessId],
    );

    // Log in as the purpose-made buyer so the expected totals are exact
    // regardless of any orders seeded for the shared demo buyer.
    const cookie = await loginAs(buyerEmail);

    const tierRow = await pool.query(
      `INSERT INTO service_tiers (tier_name, base_rate_per_kg, estimated_days, base_fee, rate_per_km)
       VALUES ($1, 10.00, 3, 50.00, 10.00) RETURNING tier_id`,
      [`Summary Tier ${suffix}`],
    );
    created.tier = tierRow.rows[0].tier_id;

    const productRows = await pool.query(
      `INSERT INTO products (business_id, product_name, unit_price, stock_quantity) VALUES
         ($1, 'Summary Product One', 150.00, 100),
         ($2, 'Summary Product Two', 300.00, 100)
       RETURNING product_id`,
      [wholesalerOneId, wholesalerTwoId],
    );
    created.products = productRows.rows.map((row) => row.product_id);
    const [productOneId, productTwoId] = created.products;

    async function insertOrder({ buyerId, wholesalerId, status, daysAgo, items }) {
      const inserted = await pool.query(
        `INSERT INTO orders (buyer_business_id, wholesaler_business_id, tier_id, status, created_at)
         VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP - ($5 || ' days')::interval)
         RETURNING order_id`,
        [buyerId, wholesalerId, created.tier, status, String(daysAgo)],
      );
      const orderId = inserted.rows[0].order_id;
      created.orders.push(orderId);
      for (const item of items) {
        await pool.query(
          `INSERT INTO order_items (order_id, product_id, quantity, unit_price_snapshot)
           VALUES ($1, $2, $3, $4)`,
          [orderId, item.productId, item.quantity, item.price],
        );
      }
      return orderId;
    }

    // Eligible 30d: 350 + 350 + 60 = 760.00 across 3 orders. 40-day and
    // cancelled/returned/foreign orders stay out.
    await insertOrder({
      buyerId: buyerBusinessId,
      wholesalerId: wholesalerOneId,
      status: "accepted",
      daysAgo: 2,
      items: [{ productId: productOneId, quantity: 2, price: "150.00" }], // 300 + 50 fee
    });
    await insertOrder({
      buyerId: buyerBusinessId,
      wholesalerId: wholesalerTwoId,
      status: "delivered",
      daysAgo: 10,
      items: [{ productId: productTwoId, quantity: 1, price: "300.00" }], // 300 + 50 fee
    });
    await insertOrder({
      buyerId: buyerBusinessId,
      wholesalerId: wholesalerOneId,
      status: "preparing",
      daysAgo: 29, // exact lower boundary of the 30-day window: included
      items: [{ productId: productOneId, quantity: 1, price: "10.00" }], // 10 + 50 fee
    });
    await insertOrder({
      buyerId: buyerBusinessId,
      wholesalerId: wholesalerOneId,
      status: "cancelled",
      daysAgo: 5,
      items: [{ productId: productOneId, quantity: 1, price: "999.00" }],
    });
    await insertOrder({
      buyerId: buyerBusinessId,
      wholesalerId: wholesalerOneId,
      status: "returned",
      daysAgo: 6,
      items: [{ productId: productOneId, quantity: 1, price: "200.00" }],
    });
    await insertOrder({
      buyerId: buyerBusinessId,
      wholesalerId: wholesalerOneId,
      status: "accepted",
      daysAgo: 40, // outside the 30-day window, inside "all"
      items: [{ productId: productOneId, quantity: 1, price: "500.00" }], // 500 + 50 fee
    });
    await insertOrder({
      buyerId: foreignBusinessId,
      wholesalerId: wholesalerOneId,
      status: "accepted",
      daysAgo: 1,
      items: [{ productId: productOneId, quantity: 1, price: "700.00" }],
    });

    const summary = await request("/api/orders/summary", { headers: { Cookie: cookie } });
    assert.equal(summary.status, 200);
    assert.equal(summary.body.period, "30d");
    assert.equal(summary.body.window.to, manilaTodayIso());
    assert.equal(summary.body.window.from, subtractIsoDays(manilaTodayIso(), 29));
    assert.equal(summary.body.total_spend, "760.00");
    assert.equal(summary.body.order_count, 3);
    assert.deepEqual(summary.body.excluded_statuses, ["cancelled", "returned"]);
    // Equal 350.00 spend on both wholesalers: the tie goes to the lower name.
    assert.deepEqual(summary.body.top_wholesaler, {
      business_id: wholesalerOneId,
      business_name: "AAA Summary Wholesaler",
      total_spend: "410.00",
    });

    const allTime = await request("/api/orders/summary?period=all", {
      headers: { Cookie: cookie },
    });
    assert.equal(allTime.status, 200);
    assert.equal(allTime.body.period, "all");
    assert.equal(allTime.body.window, null);
    assert.equal(allTime.body.total_spend, "1310.00");
    assert.equal(allTime.body.order_count, 4);
    assert.equal(allTime.body.top_wholesaler.total_spend, "960.00");

    // Reconciliation: the "all" summary equals the eligible orders the same
    // caller sees on /orders (statuses minus cancelled/returned).
    const list = await request("/api/orders?limit=50", { headers: { Cookie: cookie } });
    assert.equal(list.status, 200);
    const eligible = list.body.items.filter(
      (order) => !["cancelled", "returned"].includes(order.status),
    );
    const listedSpend = eligible
      .reduce((sum, order) => sum + Number(order.total), 0)
      .toFixed(2);
    assert.equal(listedSpend, allTime.body.total_spend);
    assert.equal(eligible.length, allTime.body.order_count);
  } finally {
    if (created.orders.length) {
      await pool.query(`DELETE FROM orders WHERE order_id = ANY($1::int[])`, [created.orders]);
    }
    if (created.products.length) {
      await pool.query(`DELETE FROM products WHERE product_id = ANY($1::int[])`, [created.products]);
    }
    if (created.tier) {
      await pool.query(`DELETE FROM service_tiers WHERE tier_id = $1`, [created.tier]);
    }
    if (created.users.length) {
      await pool.query(`DELETE FROM auth_sessions WHERE user_id = ANY($1::int[])`, [created.users]);
    }
    if (created.businesses.length) {
      await pool.query(`DELETE FROM business_memberships WHERE business_id = ANY($1::int[])`, [
        created.businesses,
      ]);
      await pool.query(`DELETE FROM businesses WHERE business_id = ANY($1::int[])`, [
        created.businesses,
      ]);
    }
    if (created.users.length) {
      await pool.query(`DELETE FROM users WHERE user_id = ANY($1::int[])`, [created.users]);
    }
    await pool.end();
  }
});
