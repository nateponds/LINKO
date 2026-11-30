import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import createApp from "./app.js";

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

const ANALYTICS_PATH = "/api/admin/analytics";
const ORDER_STATUS_KEYS = [
  "pending",
  "accepted",
  "preparing",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
];

const DAY_MS = 24 * 60 * 60 * 1000;

function dateOffset(isoDate, days) {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

test("admin analytics is rejected when unauthenticated", async () => {
  const response = await request(ANALYTICS_PATH);

  assert.equal(response.status, 401);
  assert.match(response.body.error.message, /authentication required/i);
});

test("non-admin roles cannot read admin analytics", { skip: !hasDb }, async () => {
  for (const email of ["wholesaler@linko.test", "logistics@linko.test", "courier@linko.test", "buyer@linko.test"]) {
    const cookie = await loginAs(email);
    const response = await request(ANALYTICS_PATH, { headers: { Cookie: cookie } });
    assert.equal(response.status, 403, email);
    assert.match(response.body.error.message, /forbidden/i);
  }
});

test("admin analytics serves every period without X-Active-Business", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");
  // No X-Active-Business header is sent: platform admins hold no memberships,
  // so this global aggregate must work without one.
  for (const [period, expectedBuckets] of [["7d", 7], ["30d", 30], ["90d", 90], [undefined, 30]]) {
    const response = await request(
      period ? `${ANALYTICS_PATH}?period=${period}` : ANALYTICS_PATH,
      { headers: { Cookie: cookie } },
    );
    assert.equal(response.status, 200, period ?? "default");

    const body = response.body;
    assert.equal(body.period, period ?? "30d");
    assert.match(body.window.from, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(body.window.to, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(
      (Date.parse(`${body.window.to}T00:00:00Z`) - Date.parse(`${body.window.from}T00:00:00Z`)) / DAY_MS,
      expectedBuckets - 1,
    );

    assert.deepEqual(Object.keys(body.businesses).sort(), [
      "buyers", "logistics", "newInPeriod", "pendingVerification", "total", "wholesalers",
    ]);
    for (const value of Object.values(body.businesses)) {
      assert.equal(typeof value, "number");
      assert.ok(Number.isInteger(value) && value >= 0);
    }

    assert.deepEqual(Object.keys(body.orders.byStatus).sort(), [
      "accepted", "cancelled", "delivered", "pending", "preparing", "returned", "shipped",
    ]);
    assert.equal(typeof body.orders.total, "number");
    assert.equal(typeof body.orders.grossPlacedOrderValue, "number");

    // Exactly N consecutive, zero-filled daily buckets ending on window.to.
    assert.equal(body.orders.trend.length, expectedBuckets);
    assert.equal(body.orders.trend[0].date, body.window.from);
    assert.equal(body.orders.trend.at(-1).date, body.window.to);
    for (let i = 0; i < body.orders.trend.length; i += 1) {
      const bucket = body.orders.trend[i];
      assert.match(bucket.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(typeof bucket.orders, "number");
      assert.ok(bucket.orders >= 0);
      assert.equal(typeof bucket.value, "number");
      assert.ok(bucket.value >= 0);
      if (i > 0) {
        assert.equal(
          Date.parse(`${bucket.date}T00:00:00Z`) - Date.parse(`${body.orders.trend[i - 1].date}T00:00:00Z`),
          DAY_MS,
        );
      }
    }
  }
});

test("admin analytics rejects invalid and repeated period values", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");

  const unknown = await request(`${ANALYTICS_PATH}?period=week`, { headers: { Cookie: cookie } });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.body.error.message, "period must be 7d, 30d, or 90d");

  const repeated = await request(`${ANALYTICS_PATH}?period=7d&period=30d`, { headers: { Cookie: cookie } });
  assert.equal(repeated.status, 400);
  assert.equal(repeated.body.error.message, "period must be a single string");

  const repeatedSame = await request(`${ANALYTICS_PATH}?period=7d&period=7d`, { headers: { Cookie: cookie } });
  assert.equal(repeatedSame.status, 400);

  const blank = await request(`${ANALYTICS_PATH}?period=`, { headers: { Cookie: cookie } });
  assert.equal(blank.status, 400);
});

test("admin businesses list rejects invalid and repeated drilldown filters", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");

  const invalidPaths = [
    "/api/admin/businesses?type=bogus",
    "/api/admin/businesses?type=buyer&type=wholesaler",
    "/api/admin/businesses?is_verified=maybe",
    "/api/admin/businesses?is_verified=true&is_verified=false",
    "/api/admin/businesses?from=2026-02-30",
    "/api/admin/businesses?from=not-a-date",
    "/api/admin/businesses?from=2026-11-10&from=2026-11-01",
    "/api/admin/businesses?to=2026-11-01&to=2026-11-10",
  ];
  for (const path of invalidPaths) {
    const response = await request(path, { headers: { Cookie: cookie } });
    assert.equal(response.status, 400, path);
  }

  const reversed = await request("/api/admin/businesses?from=2026-11-10&to=2026-11-01", {
    headers: { Cookie: cookie },
  });
  assert.equal(reversed.status, 400);
  assert.equal(reversed.body.error.message, "from must not be later than to");

  const valid = await request(
    "/api/admin/businesses?type=buyer&is_verified=false&from=2020-01-01&to=2030-01-01&limit=10",
    { headers: { Cookie: cookie } },
  );
  assert.equal(valid.status, 200);
  assert.ok(Array.isArray(valid.body.items));
});

test("admin analytics cohorts, values, and business drilldowns reconcile", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");
  const { createPool } = await import("./db.js");
  const pool = createPool();
  const orderIds = [];
  const productIds = [];
  const businessIds = [];

  try {
    const { rows: [wholesaler] } = await pool.query(
      `SELECT m.business_id
         FROM users u
         JOIN business_memberships m ON m.user_id = u.user_id
        WHERE u.email = 'wholesaler@linko.test' AND m.role = 'wholesaler'
        LIMIT 1`,
    );
    const { rows: [buyer] } = await pool.query(
      `SELECT m.business_id
         FROM users u
         JOIN business_memberships m ON m.user_id = u.user_id
        WHERE u.email = 'buyer@linko.test' AND m.role = 'buyer'
        LIMIT 1`,
    );
    const { rows: [tier] } = await pool.query(
      "SELECT tier_id, base_fee FROM service_tiers ORDER BY tier_id LIMIT 1",
    );
    const baseFee = Number(tier.base_fee);
    const unique = `analytics-${Date.now()}`;

    const before30 = await request(ANALYTICS_PATH, { headers: { Cookie: cookie } });
    const before7 = await request(`${ANALYTICS_PATH}?period=7d`, { headers: { Cookie: cookie } });
    const before90 = await request(`${ANALYTICS_PATH}?period=90d`, { headers: { Cookie: cookie } });
    assert.equal(before30.status, 200);
    assert.equal(before7.status, 200);
    assert.equal(before90.status, 200);

    // Controlled businesses: 4 buyers, 1 wholesaler, 1 logistics. All new
    // businesses default to is_verified = FALSE (pending verification); one
    // is created 40 days ago so it is outside the 30d window but inside 90d.
    for (const [name, type] of [
      [`${unique}-buyer`, "buyer"],
      [`${unique}-wholesaler`, "wholesaler"],
      [`${unique}-logistics`, "logistics"],
      [`${unique}-pending`, "buyer"],
    ]) {
      const { rows } = await pool.query(
        "INSERT INTO businesses (business_name, business_type) VALUES ($1, $2) RETURNING business_id",
        [name, type],
      );
      businessIds.push(rows[0].business_id);
    }
    const { rows: oldBusinessRows } = await pool.query(
      `INSERT INTO businesses (business_name, business_type, created_at)
       VALUES ($1, 'buyer', CURRENT_TIMESTAMP - INTERVAL '40 days')
       RETURNING business_id`,
      [`${unique}-old`],
    );
    businessIds.push(oldBusinessRows[0].business_id);
    const { rows: todayBusinessRows } = await pool.query(
      `INSERT INTO businesses (business_name, business_type, created_at)
       VALUES ($1, 'buyer', (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date::timestamp AT TIME ZONE 'Asia/Manila' + INTERVAL '1 minute')
       RETURNING business_id`,
      [`${unique}-today`],
    );
    businessIds.push(todayBusinessRows[0].business_id);

    const { rows: productRows } = await pool.query(
      `INSERT INTO products (business_id, product_name, sku, unit_price, stock_quantity)
       VALUES ($1, $2, $3, 10.00, 100)
       RETURNING product_id`,
      [wholesaler.business_id, unique, unique],
    );
    productIds.push(productRows[0].product_id);

    // Orders use the orders.created_at cohort with their current status. The
    // two boundary orders prove Manila-midnight bucketing: 00:30 Manila today
    // belongs to today's bucket, 23:59 Manila yesterday to yesterday's. A
    // future-dated order must never be counted.
    const MANILA_TODAY = "(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date";
    async function insertOrder(status, createdAtExpr, items) {
      const { rows } = await pool.query(
        `INSERT INTO orders (buyer_business_id, wholesaler_business_id, tier_id, status, created_at)
         VALUES ($1, $2, $3, $4, ${createdAtExpr})
         RETURNING order_id`,
        [buyer.business_id, wholesaler.business_id, tier.tier_id, status],
      );
      orderIds.push(rows[0].order_id);
      for (const [quantity, unitPrice] of items) {
        await pool.query(
          "INSERT INTO order_items (order_id, product_id, quantity, unit_price_snapshot) VALUES ($1, $2, $3, $4)",
          [rows[0].order_id, productRows[0].product_id, quantity, unitPrice],
        );
      }
      return rows[0].order_id;
    }

    // One order per status inside the window. Value = merchandise subtotal
    // plus exactly ONE base fee per order regardless of item count.
    await insertOrder("pending", "DEFAULT", [[2, "50.00"]]);           // 100.00
    // The ::timestamp cast makes the date mean Manila midnight; a bare date
    // would be read in the DB session's zone first.
    await insertOrder("shipped", `(${MANILA_TODAY})::timestamp AT TIME ZONE 'Asia/Manila' + INTERVAL '30 minutes'`, [[1, "200.00"], [3, "10.00"]]); // 230.00, multi-item
    await insertOrder("delivered", `(${MANILA_TODAY} - 1)::timestamp AT TIME ZONE 'Asia/Manila' + INTERVAL '23 hours 59 minutes'`, [[1, "40.00"]]);
    await insertOrder("accepted", "DEFAULT", []);
    await insertOrder("preparing", "DEFAULT", []);
    await insertOrder("cancelled", "DEFAULT", []);
    await insertOrder("returned", "DEFAULT", []);
    await insertOrder("delivered", "CURRENT_TIMESTAMP - INTERVAL '40 days'", [[1, "25.00"]]); // outside 7d/30d, inside 90d
    await insertOrder("pending", "CURRENT_TIMESTAMP + INTERVAL '1 day'", []); // future: never counted

    const after30 = await request(ANALYTICS_PATH, { headers: { Cookie: cookie } });
    const after7 = await request(`${ANALYTICS_PATH}?period=7d`, { headers: { Cookie: cookie } });
    const after90 = await request(`${ANALYTICS_PATH}?period=90d`, { headers: { Cookie: cookie } });
    assert.equal(after30.status, 200);
    assert.equal(after7.status, 200);
    assert.equal(after90.status, 200);

    const b30 = before30.body;
    const b7 = before7.body;
    const b90 = before90.body;
    const a30 = after30.body;
    const a7 = after7.body;
    const a90 = after90.body;

    // Order KPIs: 7 in-window orders (one per status), the 40-day-old order
    // only joins the 90d cohort, the future order joins nothing.
    assert.equal(a30.orders.total, b30.orders.total + 7);
    assert.equal(a7.orders.total, b7.orders.total + 7);
    assert.equal(a90.orders.total, b90.orders.total + 8);
    for (const status of ORDER_STATUS_KEYS) {
      assert.equal(a30.orders.byStatus[status], b30.orders.byStatus[status] + 1, status);
      assert.equal(a7.orders.byStatus[status], b7.orders.byStatus[status] + 1, status);
    }
    assert.equal(a90.orders.byStatus.delivered, b90.orders.byStatus.delivered + 2);
    assert.equal(a90.orders.byStatus.pending, b90.orders.byStatus.pending + 1);

    // Gross placed-order value: merchandise subtotal + exactly one base fee
    // per order (7d/30d: 370.00 merchandise + 7 fees; 90d adds 25.00 + 1 fee).
    // Deltas against the pre-insert baseline keep pre-existing orders out.
    assert.equal(
      (a30.orders.grossPlacedOrderValue - b30.orders.grossPlacedOrderValue).toFixed(2),
      (370 + 7 * baseFee).toFixed(2),
    );
    assert.equal(
      (a90.orders.grossPlacedOrderValue - b90.orders.grossPlacedOrderValue).toFixed(2),
      (395 + 8 * baseFee).toFixed(2),
    );

    // Trend reconciles with the headline order totals, and the Manila-midnight
    // boundary orders land in the correct daily buckets.
    assert.equal(a30.orders.trend.reduce((sum, bucket) => sum + bucket.orders, 0), a30.orders.total);
    assert.equal(a90.orders.trend.reduce((sum, bucket) => sum + bucket.orders, 0), a90.orders.total);
    const trendValue30 = a30.orders.trend.reduce((sum, bucket) => sum + bucket.value, 0);
    assert.ok(Math.abs(trendValue30 - a30.orders.grossPlacedOrderValue) < 0.001);
    assert.equal(a30.orders.trend.at(-1).orders, b30.orders.trend.at(-1).orders + 6);
    assert.equal(a30.orders.trend.at(-2).orders, b30.orders.trend.at(-2).orders + 1);
    assert.equal(a30.orders.trend.at(-2).date, dateOffset(a30.window.to, -1));
    // A mid-window day without controls keeps its (zero-filled) baseline.
    assert.equal(a30.orders.trend.at(-10).orders, b30.orders.trend.at(-10).orders);
    assert.equal(a30.orders.trend.at(-10).value, b30.orders.trend.at(-10).value);

    // Business KPIs: type counts and pending verification are current
    // all-time counts; newInPeriod uses created_at and the Manila window.
    assert.equal(a30.businesses.total, b30.businesses.total + 6);
    assert.equal(a30.businesses.buyers, b30.businesses.buyers + 4);
    assert.equal(a30.businesses.wholesalers, b30.businesses.wholesalers + 1);
    assert.equal(a30.businesses.logistics, b30.businesses.logistics + 1);
    assert.equal(a30.businesses.pendingVerification, b30.businesses.pendingVerification + 6);
    assert.equal(a30.businesses.newInPeriod, b30.businesses.newInPeriod + 5);
    assert.equal(a7.businesses.newInPeriod, b7.businesses.newInPeriod + 5);
    assert.equal(a90.businesses.newInPeriod, b90.businesses.newInPeriod + 6);

    // Every business drilldown total matches the analytics KPI exactly.
    const buyerList = await request("/api/admin/businesses?type=buyer&limit=50", { headers: { Cookie: cookie } });
    assert.equal(buyerList.status, 200);
    assert.equal(buyerList.body.pagination.total_items, a30.businesses.buyers);
    const wholesalerList = await request("/api/admin/businesses?type=wholesaler&limit=50", { headers: { Cookie: cookie } });
    assert.equal(wholesalerList.status, 200);
    assert.equal(wholesalerList.body.pagination.total_items, a30.businesses.wholesalers);
    const logisticsList = await request("/api/admin/businesses?type=logistics&limit=50", { headers: { Cookie: cookie } });
    assert.equal(logisticsList.status, 200);
    assert.equal(logisticsList.body.pagination.total_items, a30.businesses.logistics);
    const pendingList = await request("/api/admin/businesses?is_verified=false&limit=50", { headers: { Cookie: cookie } });
    assert.equal(pendingList.status, 200);
    assert.equal(pendingList.body.pagination.total_items, a30.businesses.pendingVerification);
    const newList = await request(
      `/api/admin/businesses?from=${a30.window.from}&to=${a30.window.to}&limit=50`,
      { headers: { Cookie: cookie } },
    );
    assert.equal(newList.status, 200);
    assert.equal(newList.body.pagination.total_items, a30.businesses.newInPeriod);

    // Aggregates only: no order, membership-pair, product, or price detail.
    const serialized = JSON.stringify(a30);
    for (const forbidden of ['"order_id"', '"buyer_business_id"', '"wholesaler_business_id"', '"product_id"', '"unit_price', '"invoice']) {
      assert.ok(!serialized.includes(forbidden), `analytics leaked ${forbidden}`);
    }
  } finally {
    if (orderIds.length > 0) {
      await pool.query("DELETE FROM order_items WHERE order_id = ANY($1::int[])", [orderIds]);
      await pool.query("DELETE FROM orders WHERE order_id = ANY($1::int[])", [orderIds]);
    }
    if (productIds.length > 0) {
      await pool.query("DELETE FROM products WHERE product_id = ANY($1::int[])", [productIds]);
    }
    if (businessIds.length > 0) {
      await pool.query("DELETE FROM businesses WHERE business_id = ANY($1::int[])", [businessIds]);
    }
    await pool.end();
  }
});
