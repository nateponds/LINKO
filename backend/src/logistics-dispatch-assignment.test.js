import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import createApp from "./app.js";
import { createPool } from "./db.js";
import { FAIL_REASONS } from "./routes/logistics/shared.js";

// Issue #80: dispatch scans (Out for Delivery / Out for Return) must carry an
// explicit courier; every other allowed status still unassigns when courier_id
// is omitted. tracking_logs stays the source of truth: a rejected scan leaves
// history, status, assignment, and list views untouched. DB-backed, skips
// without DATABASE_URL, relies on the dev seed accounts (backend/seeds/
// dev_seed.sql; password "Password123!" for every account).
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
  assert.equal(response.status, 200, `login should succeed for ${email}`);
  assert.match(response.setCookie, /linko_session=/);
  return response.setCookie.split(";")[0];
}

async function getBusinessIdByName(pool, name) {
  const { rows } = await pool.query(
    "SELECT business_id FROM businesses WHERE business_name = $1",
    [name],
  );
  assert.ok(rows[0], `expected business ${name} to exist`);
  return rows[0].business_id;
}

async function getAddressIdForBusiness(pool, businessName) {
  const businessId = await getBusinessIdByName(pool, businessName);
  const { rows } = await pool.query(
    "SELECT address_id FROM addresses WHERE business_id = $1 ORDER BY address_id LIMIT 1",
    [businessId],
  );
  assert.ok(rows[0], `expected business ${businessName} to have an address`);
  return rows[0].address_id;
}

// Same latest-log ordering the route itself uses (scanned_at DESC, log_id DESC).
const LATEST_LOG_SQL = `SELECT log_id, status_update, courier_id
  FROM tracking_logs
 WHERE parcel_id = $1
 ORDER BY scanned_at DESC, log_id DESC
 LIMIT 1`;

const LOG_COUNT_SQL =
  "SELECT count(*)::int AS n FROM tracking_logs WHERE parcel_id = $1";

async function bookParcel(pool, cookie) {
  const senderId = await getBusinessIdByName(pool, "Cebu Fresh Wholesale");
  const receiverId = await getBusinessIdByName(
    pool,
    "Sunrise Retail Cooperative",
  );
  const originAddressId = await getAddressIdForBusiness(
    pool,
    "Cebu Fresh Wholesale",
  );
  const destinationAddressId = await getAddressIdForBusiness(
    pool,
    "Sunrise Retail Cooperative",
  );
  const created = await request("/api/parcels", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      sender_id: senderId,
      receiver_id: receiverId,
      tier_id: 1,
      origin_address_id: originAddressId,
      destination_address_id: destinationAddressId,
      weight_kg: 2.5,
      payment_method: "Prepaid",
    }),
  });
  assert.equal(created.status, 201, "coordinator booking should succeed");
  assert.match(created.body.parcel_id, /^LKO-\d{8}$/);
  return created.body.parcel_id;
}

async function scan(cookie, parcelId, status, extra = {}) {
  return request(`/api/parcels/${parcelId}/tracking`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ status_update: status, ...extra }),
  });
}

// Walk a fresh booking to "Departed Branch" with courier A, mirroring the
// normal hub line-haul: claim -> arrive -> depart (branch carried forward).
async function scanToDeparted(cookie, parcelId, courierA) {
  for (const status of ["Picked Up", "Arrived at Branch", "Departed Branch"]) {
    const response = await scan(cookie, parcelId, status, {
      courier_id: courierA,
    });
    assert.equal(response.status, 201, `${status} with a courier should be accepted`);
  }
}

// Walk a fresh booking into the locked return leg: three soft fails, each
// retried with an Out for Delivery scan in between (Delivery Failed -> Delivery
// Failed is not an edge), then the branch arrival that only allows
// Out for Return next.
async function scanToReturnLeg(cookie, parcelId, courierA) {
  const steps = [
    { status: "Picked Up", courier_id: courierA },
    { status: "Out for Delivery", courier_id: courierA },
    { status: "Delivery Failed", remarks: FAIL_REASONS[0] },
    { status: "Out for Delivery", courier_id: courierA },
    { status: "Delivery Failed", remarks: FAIL_REASONS[0] },
    { status: "Out for Delivery", courier_id: courierA },
    { status: "Delivery Failed", remarks: FAIL_REASONS[0] },
    { status: "Arrived at Branch", courier_id: courierA },
  ];
  for (const step of steps) {
    const response = await scan(cookie, parcelId, step.status, {
      courier_id: step.courier_id,
      remarks: step.remarks,
    });
    assert.equal(response.status, 201, `${step.status} should be accepted`);
  }
}

test("parcel tracking endpoint stays protected", async () => {
  const anonymous = await request("/api/parcels/LKO-00000000/tracking", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status_update: "Picked Up" }),
  });
  assert.equal(anonymous.status, 401);

  const buyerCookie = await loginAs("buyer@linko.test");
  const forbidden = await request("/api/parcels/LKO-00000000/tracking", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: buyerCookie },
    body: JSON.stringify({ status_update: "Picked Up" }),
  });
  assert.equal(forbidden.status, 403);
});

test(
  "Out for Delivery without a courier is rejected and leaves no trace",
  { skip: !hasDb },
  async () => {
    const coordinatorCookie = await loginAs("logistics@linko.test");
    const pool = createPool();
    let parcelId;
    try {
      const { rows: courierRows } = await pool.query(
        "SELECT courier_id FROM couriers WHERE is_active ORDER BY courier_id LIMIT 1",
      );
      assert.ok(courierRows[0], "seed needs at least one active courier");
      const courierA = courierRows[0].courier_id;
      parcelId = await bookParcel(pool, coordinatorCookie);
      await scanToDeparted(coordinatorCookie, parcelId, courierA);

      const rejected = await scan(
        coordinatorCookie,
        parcelId,
        "Out for Delivery",
      );
      assert.equal(rejected.status, 400);
      assert.equal(
        rejected.body.error.message,
        "courier_id is required for Out for Delivery",
      );

      const { rows: countRows } = await pool.query(LOG_COUNT_SQL, [parcelId]);
      // Booking writes the initial Order Created log, so the walk leaves 4.
      assert.equal(countRows[0].n, 4, "rejected scan must not append a log");
      const latest = await pool.query(LATEST_LOG_SQL, [parcelId]);
      assert.equal(latest.rows[0].status_update, "Departed Branch");
      assert.equal(latest.rows[0].courier_id, courierA);

      // List views still see the untouched, courier-held parcel.
      const held = await request(
        `/api/parcels?courier_id=${courierA}&limit=50`,
        { headers: { Cookie: coordinatorCookie } },
      );
      assert.equal(held.status, 200);
      assert.ok(
        held.body.items.some((p) => p.parcel_id === parcelId),
        "parcel must stay on the courier's list after the rejected dispatch",
      );
      const available = await request("/api/parcels?assignment=available&limit=50", {
        headers: { Cookie: coordinatorCookie },
      });
      assert.equal(available.status, 200);
      assert.ok(
        !available.body.items.some((p) => p.parcel_id === parcelId),
        "parcel must not reappear in the unassigned pool after a rejected dispatch",
      );
    } finally {
      if (parcelId) {
        await pool.query("DELETE FROM parcels WHERE parcel_id = $1", [parcelId]);
      }
      await pool.end();
    }
  },
);

test(
  "Out for Return without a courier is rejected and leaves no trace",
  { skip: !hasDb },
  async () => {
    const coordinatorCookie = await loginAs("logistics@linko.test");
    const pool = createPool();
    let parcelId;
    try {
      const { rows: courierRows } = await pool.query(
        "SELECT courier_id FROM couriers WHERE is_active ORDER BY courier_id LIMIT 1",
      );
      assert.ok(courierRows[0], "seed needs at least one active courier");
      const courierA = courierRows[0].courier_id;
      parcelId = await bookParcel(pool, coordinatorCookie);
      await scanToReturnLeg(coordinatorCookie, parcelId, courierA);

      const rejected = await scan(coordinatorCookie, parcelId, "Out for Return");
      assert.equal(rejected.status, 400);
      assert.equal(
        rejected.body.error.message,
        "courier_id is required for Out for Return",
      );

      const { rows: countRows } = await pool.query(LOG_COUNT_SQL, [parcelId]);
      // Booking log + 8 return-leg scans (3 fails, 2 retries, claim, arrival).
      assert.equal(countRows[0].n, 9, "rejected scan must not append a log");
      const latest = await pool.query(LATEST_LOG_SQL, [parcelId]);
      assert.equal(latest.rows[0].status_update, "Arrived at Branch");
      assert.equal(latest.rows[0].courier_id, courierA);
    } finally {
      if (parcelId) {
        await pool.query("DELETE FROM parcels WHERE parcel_id = $1", [parcelId]);
      }
      await pool.end();
    }
  },
);

test(
  "valid dispatches insert the explicit courier and preserve history",
  { skip: !hasDb },
  async () => {
    const coordinatorCookie = await loginAs("logistics@linko.test");
    const pool = createPool();
    const parcelIds = [];
    try {
      const { rows: courierRows } = await pool.query(
        "SELECT courier_id FROM couriers WHERE is_active ORDER BY courier_id LIMIT 2",
      );
      assert.ok(courierRows.length >= 2, "seed needs two active couriers");
      const [courierA, courierB] = courierRows.map((row) => row.courier_id);

      // Forward journey: Departed Branch -> Out for Delivery with courier B.
      const forwardId = await bookParcel(pool, coordinatorCookie);
      parcelIds.push(forwardId);
      await scanToDeparted(coordinatorCookie, forwardId, courierA);
      const dispatched = await scan(
        coordinatorCookie,
        forwardId,
        "Out for Delivery",
        { courier_id: courierB },
      );
      assert.equal(dispatched.status, 201);
      assert.equal(dispatched.body.courier_id, courierB);
      const { rows: forwardLogs } = await pool.query(
        `SELECT courier_id FROM tracking_logs
          WHERE parcel_id = $1 ORDER BY log_id ASC`,
        [forwardId],
      );
      assert.deepEqual(
        forwardLogs.map((row) => row.courier_id),
        // First row is the booking's courier-less Order Created log.
        [null, courierA, courierA, courierA, courierB],
        "older scans must keep their courier; only the dispatch carries B",
      );

      // Return leg: Out for Return with courier B after the locked arrival.
      const returnId = await bookParcel(pool, coordinatorCookie);
      parcelIds.push(returnId);
      await scanToReturnLeg(coordinatorCookie, returnId, courierA);
      const returned = await scan(
        coordinatorCookie,
        returnId,
        "Out for Return",
        { courier_id: courierB },
      );
      assert.equal(returned.status, 201);
      assert.equal(returned.body.courier_id, courierB);
      const latest = await pool.query(LATEST_LOG_SQL, [returnId]);
      assert.equal(latest.rows[0].status_update, "Out for Return");
      assert.equal(latest.rows[0].courier_id, courierB);
    } finally {
      for (const id of parcelIds) {
        await pool.query("DELETE FROM parcels WHERE parcel_id = $1", [id]);
      }
      await pool.end();
    }
  },
);

test(
  "omitting courier_id on non-dispatch statuses still unassigns to the pool",
  { skip: !hasDb },
  async () => {
    const coordinatorCookie = await loginAs("logistics@linko.test");
    const pool = createPool();
    let parcelId;
    try {
      const { rows: courierRows } = await pool.query(
        "SELECT courier_id FROM couriers WHERE is_active ORDER BY courier_id LIMIT 1",
      );
      assert.ok(courierRows[0], "seed needs at least one active courier");
      const courierA = courierRows[0].courier_id;
      parcelId = await bookParcel(pool, coordinatorCookie);

      const claimed = await scan(coordinatorCookie, parcelId, "Picked Up", {
        courier_id: courierA,
      });
      assert.equal(claimed.status, 201);
      assert.equal(claimed.body.courier_id, courierA);

      const unassigned = await scan(
        coordinatorCookie,
        parcelId,
        "Arrived at Branch",
      );
      assert.equal(unassigned.status, 201);
      assert.equal(unassigned.body.courier_id, null);

      const detail = await request(`/api/parcels/${parcelId}`, {
        headers: { Cookie: coordinatorCookie },
      });
      assert.equal(detail.status, 200);
      assert.equal(detail.body.current_status, "Arrived at Branch");
      assert.equal(detail.body.latest_courier_id, null);

      // History still exposes the former courier on its original scan.
      const { rows: logs } = await pool.query(
        `SELECT status_update, courier_id FROM tracking_logs
          WHERE parcel_id = $1 ORDER BY log_id ASC`,
        [parcelId],
      );
      // Booking's Order Created log, the courier claim, then the unassignment.
      assert.equal(logs.length, 3);
      assert.equal(logs[0].status_update, "Order Created");
      assert.equal(logs[0].courier_id, null);
      assert.equal(logs[1].status_update, "Picked Up");
      assert.equal(logs[1].courier_id, courierA);
      assert.equal(logs[2].status_update, "Arrived at Branch");
      assert.equal(logs[2].courier_id, null);

      const available = await request("/api/parcels?assignment=available&limit=50", {
        headers: { Cookie: coordinatorCookie },
      });
      assert.equal(available.status, 200);
      assert.ok(
        available.body.items.some((p) => p.parcel_id === parcelId),
        "unassigned parcel belongs back in the available pool",
      );
      const held = await request(
        `/api/parcels?courier_id=${courierA}&limit=50`,
        { headers: { Cookie: coordinatorCookie } },
      );
      assert.equal(held.status, 200);
      assert.ok(
        !held.body.items.some((p) => p.parcel_id === parcelId),
        "unassigned parcel must leave the courier's list",
      );
    } finally {
      if (parcelId) {
        await pool.query("DELETE FROM parcels WHERE parcel_id = $1", [parcelId]);
      }
      await pool.end();
    }
  },
);
