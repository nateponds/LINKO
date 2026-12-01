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

test("admin operations aggregate is rejected when unauthenticated", async () => {
  const response = await request("/api/admin/operations");

  assert.equal(response.status, 401);
  assert.match(response.body.error.message, /authentication required/i);
});

test("non-admin cannot read the operations aggregate", { skip: !hasDb }, async () => {
  for (const email of ["wholesaler@linko.test", "logistics@linko.test", "courier@linko.test", "buyer@linko.test"]) {
    const cookie = await loginAs(email);
    const response = await request("/api/admin/operations", {
      headers: { Cookie: cookie },
    });
    assert.equal(response.status, 403, email);
    assert.match(response.body.error.message, /forbidden/i);
  }
});

test("admin operations aggregate matches live order, parcel, stock, and courier rows", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");
  const { createPool } = await import("./db.js");
  const pool = createPool();
  const parcelIds = [];
  let orderId;
  let courierId;
  let productId;
  let previousStock;

  try {
    const before = await request("/api/admin/operations", { headers: { Cookie: cookie } });
    assert.equal(before.status, 200);
    assert.deepEqual(Object.keys(before.body.openOrders).sort(), [
      "accepted",
      "pending",
      "preparing",
      "shipped",
    ]);
    for (const count of Object.values(before.body.openOrders)) {
      assert.equal(typeof count, "number");
    }
    assert.equal(typeof before.body.unassignedOrBranchlessParcels, "number");
    assert.equal(typeof before.body.lowStockProducts, "number");
    assert.equal(typeof before.body.activeCouriers, "number");

    const businesses = await pool.query(
      `SELECT business_name, business_id, logistics_address_id
         FROM businesses
        WHERE business_name = ANY($1::text[])`,
      [["Cebu Fresh Wholesale", "Sunrise Retail Cooperative"]],
    );
    const byName = Object.fromEntries(businesses.rows.map((row) => [row.business_name, row]));
    const wholesaler = byName["Cebu Fresh Wholesale"];
    const buyer = byName["Sunrise Retail Cooperative"];
    assert.ok(wholesaler?.logistics_address_id);
    assert.ok(buyer?.logistics_address_id);
    const tier = await pool.query("SELECT tier_id FROM service_tiers ORDER BY tier_id LIMIT 1");
    const tierId = tier.rows[0].tier_id;

    const insertedOrder = await pool.query(
      `INSERT INTO orders (buyer_business_id, wholesaler_business_id, tier_id, status)
       VALUES ($1, $2, $3, 'pending')
       RETURNING order_id`,
      [buyer.business_id, wholesaler.business_id, tierId],
    );
    orderId = insertedOrder.rows[0].order_id;

    const product = await pool.query(
      `SELECT product_id, stock_quantity
         FROM products
        WHERE business_id = $1 AND is_active
          AND stock_quantity > 10
        ORDER BY product_id
        LIMIT 1`,
      [wholesaler.business_id],
    );
    assert.ok(product.rows[0], "expected an in-stock wholesaler product to restock-test");
    productId = product.rows[0].product_id;
    previousStock = product.rows[0].stock_quantity;
    await pool.query("UPDATE products SET stock_quantity = 3 WHERE product_id = $1", [productId]);

    const courier = await pool.query(
      `INSERT INTO couriers (full_name, is_active)
       VALUES ('Decision Metric Courier', TRUE)
       RETURNING courier_id`,
    );
    courierId = courier.rows[0].courier_id;

    const branch = await pool.query(
      "SELECT branch_id FROM branches WHERE is_active ORDER BY branch_id LIMIT 1",
    );
    const branchId = branch.rows[0].branch_id;

    async function insertParcel({ id, status, scannedAt, branchId: logBranch, courierId: logCourier }) {
      await pool.query(
        `INSERT INTO parcels (
           parcel_id, sender_id, receiver_id, tier_id,
           origin_address_id, destination_address_id, weight_kg
         ) VALUES ($1, $2, $3, $4, $5, $6, 1.5)`,
        [
          id,
          wholesaler.business_id,
          buyer.business_id,
          tierId,
          wholesaler.logistics_address_id,
          buyer.logistics_address_id,
        ],
      );
      await pool.query(
        `INSERT INTO tracking_logs (parcel_id, status_update, scanned_at, branch_id, courier_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, status, scannedAt, logBranch, logCourier],
      );
      parcelIds.push(id);
    }

    await insertParcel({
      id: `LKO-DECAGE${Date.now().toString().slice(-6)}`,
      status: "Order Created",
      scannedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      branchId: null,
      courierId: null,
    });
    await insertParcel({
      id: `LKO-DECFRESH${Date.now().toString().slice(-5)}`,
      status: "Order Created",
      scannedAt: new Date(),
      branchId,
      courierId: null,
    });
    await insertParcel({
      id: `LKO-DECDONE${Date.now().toString().slice(-6)}`,
      status: "Delivered",
      scannedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
      branchId: null,
      courierId: null,
    });

    const after = await request("/api/admin/operations", { headers: { Cookie: cookie } });
    assert.equal(after.status, 200);
    assert.equal(after.body.openOrders.pending, before.body.openOrders.pending + 1);
    assert.equal(after.body.openOrders.accepted, before.body.openOrders.accepted);
    assert.equal(after.body.lowStockProducts, before.body.lowStockProducts + 1);
    assert.equal(after.body.activeCouriers, before.body.activeCouriers + 1);
    // Aging branchless + fresh unassigned count. The delivered branchless
    // parcel is terminal, so it is not an open assignment.
    assert.equal(
      after.body.unassignedOrBranchlessParcels,
      before.body.unassignedOrBranchlessParcels + 2,
    );
  } finally {
    if (parcelIds.length) {
      await pool.query("DELETE FROM parcels WHERE parcel_id = ANY($1::text[])", [parcelIds]);
    }
    if (orderId) await pool.query("DELETE FROM orders WHERE order_id = $1", [orderId]);
    if (courierId) await pool.query("DELETE FROM couriers WHERE courier_id = $1", [courierId]);
    if (productId != null) {
      await pool.query("UPDATE products SET stock_quantity = $1 WHERE product_id = $2", [
        previousStock,
        productId,
      ]);
    }
    await pool.end();
  }
});

test("logistics decision counts are rejected for non-coordinators", { skip: !hasDb }, async () => {
  const unauthenticated = await request("/api/logistics/decisions");
  assert.equal(unauthenticated.status, 401);

  for (const email of ["wholesaler@linko.test", "buyer@linko.test", "courier@linko.test"]) {
    const cookie = await loginAs(email);
    const response = await request("/api/logistics/decisions", {
      headers: { Cookie: cookie },
    });
    assert.equal(response.status, 403, email);
  }
});

test("logistics decision counts follow unassigned, aging, and active-load rows", { skip: !hasDb }, async () => {
  const cookie = await loginAs("logistics@linko.test");
  const { createPool } = await import("./db.js");
  const pool = createPool();
  const parcelIds = [];

  try {
    const before = await request("/api/logistics/decisions", { headers: { Cookie: cookie } });
    assert.equal(before.status, 200);
    assert.equal(typeof before.body.unassignedParcels, "number");
    assert.equal(typeof before.body.agingPendingParcels, "number");
    assert.equal(typeof before.body.courierActiveLoad, "number");
    assert.equal(typeof before.body.stuckParcels, "number");

    const businesses = await pool.query(
      `SELECT business_name, business_id, logistics_address_id
         FROM businesses
        WHERE business_name = ANY($1::text[])`,
      [["Cebu Fresh Wholesale", "Sunrise Retail Cooperative"]],
    );
    const byName = Object.fromEntries(businesses.rows.map((row) => [row.business_name, row]));
    const wholesaler = byName["Cebu Fresh Wholesale"];
    const buyer = byName["Sunrise Retail Cooperative"];
    const tierId = (await pool.query("SELECT tier_id FROM service_tiers ORDER BY tier_id LIMIT 1")).rows[0].tier_id;
    const courierId = (await pool.query("SELECT courier_id FROM couriers WHERE is_active ORDER BY courier_id LIMIT 1")).rows[0].courier_id;
    const branchId = (await pool.query("SELECT branch_id FROM branches WHERE is_active ORDER BY branch_id LIMIT 1")).rows[0].branch_id;

    async function insertParcel(id, status, scannedAt, logBranch, logCourier) {
      await pool.query(
        `INSERT INTO parcels (
           parcel_id, sender_id, receiver_id, tier_id,
           origin_address_id, destination_address_id, weight_kg
         ) VALUES ($1, $2, $3, $4, $5, $6, 1.25)`,
        [
          id,
          wholesaler.business_id,
          buyer.business_id,
          tierId,
          wholesaler.logistics_address_id,
          buyer.logistics_address_id,
        ],
      );
      await pool.query(
        `INSERT INTO tracking_logs (parcel_id, status_update, scanned_at, branch_id, courier_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, status, scannedAt, logBranch, logCourier],
      );
      parcelIds.push(id);
    }

    const stamp = Date.now().toString().slice(-6);
    await insertParcel(`LKO-AGE${stamp}`, "Order Created", new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), branchId, null);
    await insertParcel(`LKO-NEW${stamp}`, "Order Created", new Date(Date.now() - 12 * 60 * 60 * 1000), branchId, null);
    await insertParcel(`LKO-LOD${stamp}`, "Out for Delivery", new Date(), branchId, courierId);

    const after = await request("/api/logistics/decisions", { headers: { Cookie: cookie } });
    assert.equal(after.status, 200);
    assert.equal(after.body.unassignedParcels, before.body.unassignedParcels + 2);
    assert.equal(after.body.agingPendingParcels, before.body.agingPendingParcels + 1);
    assert.equal(after.body.courierActiveLoad, before.body.courierActiveLoad + 1);
    // The 3-day-old Order Created parcel is the only stuck one: the fresh
    // pending scan and the just-scanned Out for Delivery are too recent.
    assert.equal(after.body.stuckParcels, before.body.stuckParcels + 1);
  } finally {
    if (parcelIds.length) {
      await pool.query("DELETE FROM parcels WHERE parcel_id = ANY($1::text[])", [parcelIds]);
    }
    await pool.end();
  }
});

test("delivery metrics use scan dates and the overdue filter returns the counted parcels", { skip: !hasDb }, async () => {
  const headers = { Cookie: await loginAs("logistics@linko.test") };
  const { createPool } = await import("./db.js");
  const pool = createPool();
  const prefix = `SLA-${Date.now()}-`;
  const parcelIds = [];

  try {
    const before = await request("/api/logistics/decisions", { headers });
    assert.equal(before.status, 200);
    const baseline = before.body.deliveryPerformance;
    assert.equal(baseline.periodDays, 30);

    // Offsets are relative to Manila today. A 00:30 local scan exercises the
    // date boundary against UTC, where the same scan occurs the day before.
    const fixtures = [
      { status: "Delivered", scanDays: -29, etaDays: -29 },
      { status: "Delivered", scanDays: -2, etaDays: -3 },
      { status: "Delivered", scanDays: -2, etaDays: null },
      { status: "Delivered", scanDays: -30, etaDays: -30 },
      { status: "Picked Up", scanDays: -32, etaDays: -31, overdue: true },
      { status: "Delivery Failed", scanDays: -1, etaDays: -1, overdue: true },
      { status: "Out for Return", scanDays: -1, etaDays: -1, overdue: true },
      { status: "Out for Delivery", scanDays: -1, etaDays: 0 },
      { status: "Out for Delivery", scanDays: -1, etaDays: null },
      { status: "Returned", scanDays: -1, etaDays: -2 },
      { status: "Cancelled", scanDays: -1, etaDays: -2 },
      { status: null, scanDays: null, etaDays: -2 },
    ];
    const expectedOverdue = [];
    for (const [index, fixture] of fixtures.entries()) {
      const parcelId = `${prefix}${index}`;
      parcelIds.push(parcelId);
      if (fixture.overdue) expectedOverdue.push(parcelId);

      await pool.query(
        `WITH calendar AS (
           SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila')::date AS today
         ),
         fixture_parcel AS (
           INSERT INTO parcels (
             parcel_id, sender_id, receiver_id, tier_id, origin_address_id,
             destination_address_id, weight_kg, estimated_delivery_date
           )
           SELECT $1, sender_id, receiver_id, tier_id, origin_address_id,
                  destination_address_id, weight_kg, today + $2::int
             FROM parcels CROSS JOIN calendar
            WHERE parcel_id = 'LKO-00000001'
           RETURNING parcel_id
         )
         INSERT INTO tracking_logs (parcel_id, status_update, scanned_at)
         SELECT parcel_id, $3::text, (today + $4::int + TIME '00:30') AT TIME ZONE 'Asia/Manila'
           FROM fixture_parcel CROSS JOIN calendar
          WHERE $3::text IS NOT NULL`,
        [parcelId, fixture.etaDays, fixture.status, fixture.scanDays],
      );
    }

    const [after, overdueList, fixtureList] = await Promise.all([
      request("/api/logistics/decisions", { headers }),
      request("/api/parcels?overdue=true&limit=10", { headers }),
      request(`/api/parcels?overdue=true&q=${prefix}`, { headers }),
    ]);
    assert.equal(after.status, 200);
    assert.equal(overdueList.status, 200);
    assert.equal(fixtureList.status, 200);
    assert.deepEqual(after.body.deliveryPerformance, {
      periodDays: 30,
      completedDeliveries: baseline.completedDeliveries + 3,
      completedWithEta: baseline.completedWithEta + 2,
      completedOnTime: baseline.completedOnTime + 1,
      overdueInFlight: baseline.overdueInFlight + expectedOverdue.length,
    });
    assert.equal(overdueList.body.pagination.total_items, after.body.deliveryPerformance.overdueInFlight);
    assert.deepEqual(
      fixtureList.body.items.map((parcel) => parcel.parcel_id).sort(),
      expectedOverdue.sort(),
    );
  } finally {
    await pool.query("DELETE FROM parcels WHERE parcel_id = ANY($1::text[])", [parcelIds]);
    await pool.end();
  }
});

test("admin parcel outcomes require an admin and validate the period", { skip: !hasDb }, async () => {
  const unauthenticated = await request("/api/admin/parcel-outcomes");
  assert.equal(unauthenticated.status, 401);

  const wholesaler = await loginAs("wholesaler@linko.test");
  const forbidden = await request("/api/admin/parcel-outcomes", {
    headers: { Cookie: wholesaler },
  });
  assert.equal(forbidden.status, 403);

  const cookie = await loginAs("admin@linko.test");
  const invalid = await request("/api/admin/parcel-outcomes?from=not-a-date", {
    headers: { Cookie: cookie },
  });
  assert.equal(invalid.status, 400);

  const reversed = await request(
    `/api/admin/parcel-outcomes?from=${encodeURIComponent("2026-01-10T00:00:00.000Z")}&to=${encodeURIComponent("2026-01-01T00:00:00.000Z")}`,
    { headers: { Cookie: cookie } },
  );
  assert.equal(reversed.status, 400);

  const outcomes = await request("/api/admin/parcel-outcomes", { headers: { Cookie: cookie } });
  assert.equal(outcomes.status, 200);
  assert.equal(typeof outcomes.body.total, "number");
  assert.equal(typeof outcomes.body.returned, "number");
  assert.equal(typeof outcomes.body.deliveryFailed, "number");

  // A window with no bookings reports zeros rather than leaking all-time rows.
  const empty = await request(
    `/api/admin/parcel-outcomes?from=${encodeURIComponent("2000-01-01T00:00:00.000Z")}&to=${encodeURIComponent("2000-01-02T00:00:00.000Z")}`,
    { headers: { Cookie: cookie } },
  );
  assert.equal(empty.status, 200);
  assert.equal(empty.body.total, 0);
  assert.equal(empty.body.returned, 0);
  assert.equal(empty.body.deliveryFailed, 0);
});

test("admin parcel outcomes count one booked-in-period cohort", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");
  const { createPool } = await import("./db.js");
  const pool = createPool();
  const parcelIds = [];

  try {
    const businesses = await pool.query(
      `SELECT business_name, business_id, logistics_address_id
         FROM businesses
        WHERE business_name = ANY($1::text[])`,
      [["Cebu Fresh Wholesale", "Sunrise Retail Cooperative"]],
    );
    const byName = Object.fromEntries(businesses.rows.map((row) => [row.business_name, row]));
    const wholesaler = byName["Cebu Fresh Wholesale"];
    const buyer = byName["Sunrise Retail Cooperative"];
    const tierId = (await pool.query("SELECT tier_id FROM service_tiers ORDER BY tier_id LIMIT 1")).rows[0].tier_id;

    async function insertParcel(id, scans) {
      await pool.query(
        `INSERT INTO parcels (
           parcel_id, sender_id, receiver_id, tier_id,
           origin_address_id, destination_address_id, weight_kg
         ) VALUES ($1, $2, $3, $4, $5, $6, 1.25)`,
        [
          id,
          wholesaler.business_id,
          buyer.business_id,
          tierId,
          wholesaler.logistics_address_id,
          buyer.logistics_address_id,
        ],
      );
      parcelIds.push(id);
      for (const [status, scannedAt] of scans) {
        await pool.query(
          `INSERT INTO tracking_logs (parcel_id, status_update, scanned_at)
           VALUES ($1, $2, $3)`,
          [id, status, scannedAt],
        );
      }
    }

    // A fixed window far in the past keeps seeded and live parcels out.
    const stamp = Date.now().toString().slice(-6);
    // Booked before the window but returned inside it: outside the cohort, so
    // it must not inflate the return rate.
    await insertParcel(`LKO-ORA${stamp}`, [
      ["Order Created", "2001-02-15T00:00:00Z"],
      ["Returned", "2001-03-10T00:00:00Z"],
    ]);
    await insertParcel(`LKO-ORB${stamp}`, [
      ["Order Created", "2001-03-05T00:00:00Z"],
      ["Returned", "2001-03-20T00:00:00Z"],
    ]);
    await insertParcel(`LKO-ORC${stamp}`, [
      ["Order Created", "2001-03-06T00:00:00Z"],
      ["Delivery Failed", "2001-03-07T00:00:00Z"],
    ]);
    await insertParcel(`LKO-ORD${stamp}`, [["Order Created", "2001-03-08T00:00:00Z"]]);

    const period = `from=${encodeURIComponent("2001-03-01T00:00:00.000Z")}&to=${encodeURIComponent("2001-03-31T23:59:59.000Z")}`;
    const outcomes = await request(`/api/admin/parcel-outcomes?${period}`, { headers: { Cookie: cookie } });
    assert.equal(outcomes.status, 200);
    assert.deepEqual(outcomes.body, { total: 3, returned: 1, deliveryFailed: 1 });
  } finally {
    if (parcelIds.length) {
      await pool.query("DELETE FROM parcels WHERE parcel_id = ANY($1::text[])", [parcelIds]);
    }
    await pool.end();
  }
});

test("wholesaler dashboard reports incoming pending and accepted orders", { skip: !hasDb }, async () => {
  const cookie = await loginAs("wholesaler@linko.test");
  const { createPool } = await import("./db.js");
  const pool = createPool();
  let orderId;

  try {
    const before = await request("/api/dashboard", { headers: { Cookie: cookie } });
    assert.equal(before.status, 200);
    assert.equal(typeof before.body.actionableOrders.pending, "number");
    assert.equal(typeof before.body.actionableOrders.accepted, "number");

    const businesses = await pool.query(
      `SELECT business_name, business_id
         FROM businesses
        WHERE business_name = ANY($1::text[])`,
      [["Cebu Fresh Wholesale", "Sunrise Retail Cooperative"]],
    );
    const byName = Object.fromEntries(businesses.rows.map((row) => [row.business_name, row]));
    const tierId = (await pool.query("SELECT tier_id FROM service_tiers ORDER BY tier_id LIMIT 1")).rows[0].tier_id;
    const inserted = await pool.query(
      `INSERT INTO orders (buyer_business_id, wholesaler_business_id, tier_id, status)
       VALUES ($1, $2, $3, 'accepted')
       RETURNING order_id`,
      [byName["Sunrise Retail Cooperative"].business_id, byName["Cebu Fresh Wholesale"].business_id, tierId],
    );
    orderId = inserted.rows[0].order_id;

    const after = await request("/api/dashboard", { headers: { Cookie: cookie } });
    assert.equal(after.body.actionableOrders.accepted, before.body.actionableOrders.accepted + 1);
    assert.equal(after.body.actionableOrders.pending, before.body.actionableOrders.pending);
  } finally {
    if (orderId) await pool.query("DELETE FROM orders WHERE order_id = $1", [orderId]);
    await pool.end();
  }
});
