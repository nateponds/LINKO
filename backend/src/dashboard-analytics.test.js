import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import createApp from "./app.js";
import { createPool } from "./db.js";

const hasDb = Boolean(process.env.DATABASE_URL);
const RANGES = [
  ["today", 24],
  ["7d", 7],
  ["30d", 30],
];

async function request(path, options) {
  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, resolve));

  try {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
    const text = await response.text();
    return {
      body: text ? JSON.parse(text) : null,
      status: response.status,
      setCookie: response.headers.get("set-cookie"),
    };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function loginAs(email) {
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Password123!" }),
  });
  assert.equal(response.status, 200);
  return response.setCookie.split(";")[0];
}

async function dashboard(cookie, range = "7d") {
  const response = await request(`/api/dashboard?range=${range}`, {
    headers: { Cookie: cookie },
  });
  assert.equal(response.status, 200);
  return response.body;
}

function assertMoneyEqual(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 0.000001, `${message}: ${actual} !== ${expected}`);
}

function assertTrendMatchesRevenue(body, expectedCount) {
  assert.equal(body.revenueTrend.length, expectedCount);
  assert.equal(body.sales.length, expectedCount);
  assert.deepEqual(
    body.revenueTrend.map((point) => point.label),
    body.sales.map((point) => point.label),
  );
  for (const point of body.revenueTrend) {
    assert.equal(typeof point.value, "number");
  }
  assertMoneyEqual(
    body.revenueTrend.reduce((sum, point) => sum + point.value, 0),
    body.revenue,
    "revenueTrend must reconcile with revenue",
  );
}

test("dashboard product statuses and invoiced revenue trends reconcile", { skip: !hasDb }, async () => {
  const cookie = await loginAs("wholesaler@linko.test");
  const pool = createPool();
  const unique = `DASH-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const quantity = 100000;
  const invoiceTotal = 41.25;
  let orderId;
  let productId;

  try {
    const { rows: [buyer] } = await pool.query(
      `SELECT m.business_id
         FROM users u
         JOIN business_memberships m ON m.user_id = u.user_id
        WHERE u.email = 'buyer@linko.test' AND m.role = 'buyer'`,
    );
    const { rows: [wholesaler] } = await pool.query(
      `SELECT m.business_id
         FROM users u
         JOIN business_memberships m ON m.user_id = u.user_id
        WHERE u.email = 'wholesaler@linko.test' AND m.role = 'wholesaler'`,
    );
    const { rows: [tier] } = await pool.query(
      "SELECT tier_id FROM service_tiers ORDER BY tier_id LIMIT 1",
    );
    const product = await pool.query(
      `INSERT INTO products (business_id, product_name, sku, unit_price, stock_quantity)
       VALUES ($1, $2, $3, 1.25, 10)
       RETURNING product_id`,
      [wholesaler.business_id, unique, unique],
    );
    productId = product.rows[0].product_id;

    const before = await dashboard(cookie);
    const order = await pool.query(
      `INSERT INTO orders (buyer_business_id, wholesaler_business_id, tier_id, status)
       VALUES ($1, $2, $3, 'pending')
       RETURNING order_id`,
      [buyer.business_id, wholesaler.business_id, tier.tier_id],
    );
    orderId = order.rows[0].order_id;
    await pool.query(
      `INSERT INTO order_items (order_id, product_id, quantity, unit_price_snapshot)
       VALUES ($1, $2, $3, 1.25)`,
      [orderId, productId, quantity],
    );

    const pending = await dashboard(cookie);
    assert.equal(pending.orders, before.orders + 1, "pending orders still count toward volume");
    assert.equal(pending.topProducts.some((productRow) => productRow.sku === unique), false);

    await pool.query("UPDATE orders SET status = 'accepted' WHERE order_id = $1", [orderId]);
    const accepted = await dashboard(cookie);
    const acceptedProduct = accepted.topProducts.find((productRow) => productRow.sku === unique);
    assert.ok(acceptedProduct, "accepted order items must appear in topProducts");
    assert.equal(acceptedProduct.sold, quantity);

    await pool.query("UPDATE orders SET status = 'cancelled' WHERE order_id = $1", [orderId]);
    const cancelled = await dashboard(cookie);
    assert.equal(cancelled.topProducts.some((productRow) => productRow.sku === unique), false);

    await pool.query("UPDATE orders SET status = 'returned' WHERE order_id = $1", [orderId]);
    const returnedTopProducts = await dashboard(cookie);
    assert.equal(
      returnedTopProducts.topProducts.some((productRow) => productRow.sku === unique),
      false,
    );

    // An old order with a newly issued invoice belongs in current revenue buckets.
    await pool.query(
      `UPDATE orders
          SET status = 'accepted', created_at = CURRENT_TIMESTAMP - INTERVAL '45 days'
        WHERE order_id = $1`,
      [orderId],
    );
    const revenueBefore = Object.fromEntries(
      await Promise.all(RANGES.map(async ([range, count]) => {
        const body = await dashboard(cookie, range);
        assertTrendMatchesRevenue(body, count);
        return [range, body];
      })),
    );
    await pool.query(
      `INSERT INTO invoices (order_id, invoice_number, total)
       VALUES ($1, $2, $3)`,
      [orderId, `INV-${unique}`, invoiceTotal],
    );

    for (const [range, count] of RANGES) {
      const body = await dashboard(cookie, range);
      const baseline = revenueBefore[range];
      assertTrendMatchesRevenue(body, count);
      assertMoneyEqual(body.revenue, baseline.revenue + invoiceTotal, `${range} revenue delta`);
      assertMoneyEqual(
        body.revenueTrend.at(-1).value,
        baseline.revenueTrend.at(-1).value + invoiceTotal,
        `${range} current issued_at bucket`,
      );
    }

    await pool.query("UPDATE orders SET status = 'returned' WHERE order_id = $1", [orderId]);
    for (const [range, count] of RANGES) {
      const body = await dashboard(cookie, range);
      assertTrendMatchesRevenue(body, count);
      assertMoneyEqual(body.revenue, revenueBefore[range].revenue, `${range} returned revenue`);
      assertMoneyEqual(
        body.revenueTrend.at(-1).value,
        revenueBefore[range].revenueTrend.at(-1).value,
        `${range} returned invoice bucket`,
      );
    }
  } finally {
    if (orderId) {
      await pool.query("DELETE FROM invoices WHERE order_id = $1", [orderId]);
      await pool.query("DELETE FROM order_items WHERE order_id = $1", [orderId]);
      await pool.query("DELETE FROM orders WHERE order_id = $1", [orderId]);
    }
    if (productId) await pool.query("DELETE FROM products WHERE product_id = $1", [productId]);
    await pool.end();
  }
});

test("dashboard low-stock and product counts track the active restocking cohort", { skip: !hasDb }, async () => {
  const cookie = await loginAs("wholesaler@linko.test");
  const pool = createPool();
  const unique = `STOCK-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const productIds = [];

  try {
    const { rows: [wholesaler] } = await pool.query(
      `SELECT m.business_id
         FROM users u
         JOIN business_memberships m ON m.user_id = u.user_id
        WHERE u.email = 'wholesaler@linko.test' AND m.role = 'wholesaler'`,
    );

    const before = await dashboard(cookie);

    // Boundary cohort: 0, 9, and 10 units need restocking; 11 does not.
    for (const quantity of [0, 9, 10, 11]) {
      const inserted = await pool.query(
        `INSERT INTO products (business_id, product_name, sku, unit_price, stock_quantity)
         VALUES ($1, $2, $3, 1.25, $4)
         RETURNING product_id`,
        [wholesaler.business_id, `${unique}-${quantity}`, `${unique}-${quantity}`, quantity],
      );
      productIds.push(inserted.rows[0].product_id);
    }

    const withCohort = await dashboard(cookie);
    assert.equal(withCohort.products, before.products + 4, "products counts every new active row");
    assert.equal(withCohort.lowStock, before.lowStock + 3, "lowStock includes 0, 9, and 10 but not 11");

    // Soft-deleting one low-stock product drops it from both counters.
    await pool.query("UPDATE products SET is_active = FALSE WHERE product_id = $1", [productIds[1]]);

    const afterSoftDelete = await dashboard(cookie);
    assert.equal(afterSoftDelete.products, before.products + 3, "soft-deleted product leaves the products count");
    assert.equal(afterSoftDelete.lowStock, before.lowStock + 2, "soft-deleted product leaves the lowStock count");
  } finally {
    for (const productId of productIds) {
      await pool.query("DELETE FROM products WHERE product_id = $1", [productId]);
    }
    await pool.end();
  }
});
