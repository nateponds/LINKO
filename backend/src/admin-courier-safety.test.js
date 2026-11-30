import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import createApp from "./app.js";
import { createPool } from "./db.js";

const hasDb = Boolean(process.env.DATABASE_URL);

async function request(path, options) {
  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
    const setCookie = response.headers.get("set-cookie");
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    return { body, status: response.status, setCookie };
  } finally {
    // The handle must close even when fetch or JSON parsing throws, or every
    // later test in the file inherits an open handle.
    await new Promise((resolve) => server.close(resolve));
  }
}

async function loginAs(email, password = "Password123!") {
  const response = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200);
  return response.setCookie.split(";")[0];
}

function jsonOptions(cookie, method, body) {
  return {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  };
}

// Vicente Duran's seeded couriers row is soft-deleted, but browser remediation
// or a prior failed run may leave it active. Tests capture the row, force the
// seeded premise, and restore whatever they found so suite order cannot matter.
async function captureVicenteProfile(pool) {
  const { rows } = await pool.query(
    `SELECT u.user_id, c.courier_id, c.is_active, c.phone_number,
            c.vehicle_type, c.assigned_branch_id
       FROM users u
       JOIN couriers c ON c.user_id = u.user_id
      WHERE u.email = 'courier8@linko.test'`,
  );
  assert.ok(rows[0], "seeded Vicente Duran has a couriers row");
  return rows[0];
}

test("courier-profile remediation is admin-only", { skip: !hasDb }, async () => {
  const unauthenticated = await request("/api/admin/users/1/courier-profile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone_number: "+63 918 000 0000", vehicle_type: "Van" }),
  });
  assert.equal(unauthenticated.status, 401);

  const cookie = await loginAs("wholesaler@linko.test");
  const forbidden = await request(
    "/api/admin/users/1/courier-profile",
    jsonOptions(cookie, "POST", { phone_number: "+63 918 000 0000", vehicle_type: "Van" }),
  );
  assert.equal(forbidden.status, 403);
});

test("admin cannot deactivate self or the last active administrator", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");
  const pool = createPool();
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `t86-admin-${stamp}@example.com`;
  let secondAdminId;

  try {
    const self = await pool.query(
      "SELECT user_id FROM users WHERE email = 'admin@linko.test'",
    );
    const selfId = self.rows[0].user_id;

    // Existing invariant: an admin can never deactivate their own account.
    const selfBlock = await request(
      `/api/admin/users/${selfId}`,
      jsonOptions(cookie, "PATCH", { is_active: false }),
    );
    assert.equal(selfBlock.status, 400);
    assert.match(selfBlock.body.error.message, /own account/);

    // A second platform admin can be deactivated while two admins are active.
    const created = await request("/api/admin/users", jsonOptions(cookie, "POST", {
      full_name: "T86 Second Admin",
      email,
      password: "Password123!",
      kind: "platform_admin",
    }));
    assert.equal(created.status, 201);
    secondAdminId = created.body.user_id;

    const demote = await request(
      `/api/admin/users/${secondAdminId}`,
      jsonOptions(cookie, "PATCH", { is_active: false }),
    );
    assert.equal(demote.status, 200);
    assert.equal(demote.body.is_active, false);

    // Only admin@linko.test is active now. Deactivating any platform_admin
    // row must hit the last-active-admin guard (defense-in-depth: the
    // self-check already blocks the reachable everyday path).
    const guarded = await request(
      `/api/admin/users/${secondAdminId}`,
      jsonOptions(cookie, "PATCH", { is_active: false }),
    );
    assert.equal(guarded.status, 400);
    assert.match(guarded.body.error.message, /last active platform administrator/);

    const reactivated = await request(
      `/api/admin/users/${secondAdminId}`,
      jsonOptions(cookie, "PATCH", { is_active: true }),
    );
    assert.equal(reactivated.status, 200);
    assert.equal(reactivated.body.is_active, true);
  } finally {
    if (secondAdminId) {
      await pool.query("DELETE FROM users WHERE user_id = $1", [secondAdminId]);
    }
    await pool.end();
  }
});

test("concurrent mutual deactivation cannot disable the last two admins", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");
  const pool = createPool();
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `t86-race-${stamp}@example.com`;
  let secondAdminId;
  let otherAdminIds = [];

  try {
    const adminA = await pool.query(
      "SELECT user_id FROM users WHERE email = 'admin@linko.test'",
    );
    const adminAId = adminA.rows[0].user_id;

    // Isolate the race to exactly two active admins: temporarily disable the
    // other seeded platform admins (captured for restoration), then add admin
    // B. With only two active admins, an unserialized check-then-update would
    // let BOTH deactivations see "2 active" and commit, reaching zero.
    const seeded = await pool.query(
      `SELECT user_id FROM users
        WHERE global_role = 'platform_admin' AND is_active AND user_id <> $1`,
      [adminAId],
    );
    otherAdminIds = seeded.rows.map((row) => row.user_id);
    if (otherAdminIds.length > 0) {
      await pool.query(
        "UPDATE users SET is_active = false WHERE user_id = ANY($1::int[])",
        [otherAdminIds],
      );
    }

    const created = await request("/api/admin/users", jsonOptions(cookie, "POST", {
      full_name: "T86 Race Admin",
      email,
      password: "Password123!",
      kind: "platform_admin",
    }));
    assert.equal(created.status, 201);
    secondAdminId = created.body.user_id;

    const adminB = await loginAs(email);

    // Both admins fire at once, each deactivating the other. Row locks alone
    // cannot serialize this (the requests lock different rows); the
    // transaction-scoped advisory lock makes each check-and-update pair
    // atomic, so the second transaction re-reads post-commit state.
    const [aResult, bResult] = await Promise.allSettled([
      request(`/api/admin/users/${secondAdminId}`, jsonOptions(cookie, "PATCH", { is_active: false })),
      request(`/api/admin/users/${adminAId}`, jsonOptions(adminB, "PATCH", { is_active: false })),
    ]);
    assert.equal(aResult.status, "fulfilled");
    assert.equal(bResult.status, "fulfilled");
    const outcomes = [aResult.value, bResult.value];
    const successes = outcomes.filter((result) => result.status === 200);
    assert.equal(successes.length, 1, `exactly one deactivation succeeds, got ${JSON.stringify(outcomes.map((r) => r.status))}`);
    for (const result of outcomes) {
      if (result.status !== 200) {
        assert.ok(
          result.status === 400 || result.status === 401,
          `refusal is 400 or 401, got ${result.status}: ${JSON.stringify(result.body)}`,
        );
        if (result.status === 400) {
          assert.match(result.body.error.message, /last active platform administrator/);
        }
      }
    }

    const after = await pool.query(
      "SELECT COUNT(*)::int AS count FROM users WHERE global_role = 'platform_admin' AND is_active",
    );
    assert.equal(after.rows[0].count, 1, "exactly one active admin remains after the race");

    // Reactivate outside the API: a losing deactivation deletes the target's
    // auth_sessions, so its cookie can no longer authenticate a PATCH.
    await pool.query("UPDATE users SET is_active = true WHERE user_id = $1", [adminAId]);
  } finally {
    if (secondAdminId) {
      await pool.query("DELETE FROM users WHERE user_id = $1", [secondAdminId]);
    }
    if (otherAdminIds.length > 0) {
      await pool.query(
        "UPDATE users SET is_active = true WHERE user_id = ANY($1::int[])",
        [otherAdminIds],
      );
    }
    await pool.query("UPDATE users SET is_active = true WHERE user_id = (SELECT user_id FROM users WHERE email = 'admin@linko.test')");
    await pool.end();
  }
});

test("users list flags couriers without an active profile", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");
  const pool = createPool();
  let originalProfile;
  try {
    // Seeded repro: Vicente Duran is an active courier user whose couriers
    // row is soft-deleted, so he is missing from Logistics Management. Force
    // that premise before asserting the flag behaviour.
    originalProfile = await captureVicenteProfile(pool);
    await pool.query(
      "UPDATE couriers SET is_active = false WHERE courier_id = $1",
      [originalProfile.courier_id],
    );

    // The users list sorts created_at DESC, so seeded rows sit on the last
    // pages; the q filter is the deterministic way to fetch them by identity.
    const search = async (term) => {
      const listed = await request(`/api/admin/users?q=${encodeURIComponent(term)}`, {
        headers: { Cookie: cookie },
      });
      assert.equal(listed.status, 200);
      return listed.body.items;
    };

    const vicente = (await search("courier8@linko.test")).find(
      (u) => u.email === "courier8@linko.test",
    );
    assert.ok(vicente, "seeded Vicente Duran present");
    assert.equal(vicente.is_active, true);
    assert.ok(vicente.memberships.some((m) => m.role === "courier"));
    assert.ok(vicente.courier_profile);
    assert.equal(vicente.courier_profile.is_active, false);

    // Active couriers surface their active profile.
    const carlo = (await search("Carlo")).find((u) => u.full_name === "Carlo Courier");
    assert.ok(carlo, "seeded Carlo Courier present");
    assert.equal(carlo.courier_profile.is_active, true);

    // Non-courier users carry no courier profile at all.
    const nonCourier = (await search("wholesaler@linko.test")).find(
      (u) => u.email === "wholesaler@linko.test",
    );
    assert.ok(nonCourier, "at least one non-courier business user present");
    assert.equal(nonCourier.courier_profile, null);
  } finally {
    if (originalProfile) {
      await pool.query(
        "UPDATE couriers SET is_active = $2 WHERE courier_id = $1",
        [originalProfile.courier_id, originalProfile.is_active],
      );
    }
    await pool.end();
  }
});

test("couriers holding active parcels cannot be deleted", { skip: !hasDb }, async () => {
  const cookie = await loginAs("logistics@linko.test");
  const pool = createPool();
  try {
    const list = await request("/api/couriers?limit=50", {
      headers: { Cookie: cookie },
    });
    assert.equal(list.status, 200);
    const carlo = list.body.items.find((c) => c.full_name === "Carlo Courier");
    assert.ok(carlo, "seeded Carlo Courier present");
    assert.ok(carlo.active_parcel_count >= 1, "Carlo holds active parcels");

    const blocked = await request(`/api/couriers/${carlo.courier_id}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(blocked.status, 409);
    assert.match(
      blocked.body.error.message,
      new RegExp(`${carlo.active_parcel_count} active parcel\\(s\\); reassign`),
    );

    const stillActive = await pool.query(
      "SELECT is_active FROM couriers WHERE courier_id = $1",
      [carlo.courier_id],
    );
    assert.equal(stillActive.rows[0].is_active, true);
  } finally {
    await pool.end();
  }
});

test("courier delete validates the route id strictly", { skip: !hasDb }, async () => {
  const cookie = await loginAs("logistics@linko.test");
  const notANumber = await request("/api/couriers/not-a-number", {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  assert.equal(notANumber.status, 400);
  assert.match(notANumber.body.error.message, /positive integer/);

  const outOfRange = await request("/api/couriers/99999999999", {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  assert.equal(outOfRange.status, 400);
  assert.match(outOfRange.body.error.message, /positive integer/);
});

test("couriers without active parcels soft-delete cleanly", { skip: !hasDb }, async () => {
  const adminCookie = await loginAs("admin@linko.test");
  const cookie = await loginAs("logistics@linko.test");
  const pool = createPool();
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `t86-courier-${stamp}@example.com`;
  let courierId;

  try {
    const branch = await pool.query(
      "SELECT branch_id FROM branches WHERE is_active ORDER BY branch_id LIMIT 1",
    );
    const created = await request("/api/admin/users", jsonOptions(adminCookie, "POST", {
      full_name: "T86 Delete Me",
      email,
      password: "Password123!",
      kind: "courier",
      phone_number: "+639170001122",
      vehicle_type: "Motorcycle",
      assigned_branch_id: branch.rows[0].branch_id,
    }));
    assert.equal(created.status, 201);
    const row = await pool.query(
      "SELECT courier_id FROM couriers WHERE user_id = $1",
      [created.body.user_id],
    );
    courierId = row.rows[0].courier_id;

    const deleted = await request(`/api/couriers/${courierId}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(deleted.status, 204);

    const after = await pool.query(
      "SELECT is_active FROM couriers WHERE courier_id = $1",
      [courierId],
    );
    assert.equal(after.rows[0].is_active, false);

    const repeat = await request(`/api/couriers/${courierId}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(repeat.status, 404);
  } finally {
    if (courierId) {
      await pool.query("DELETE FROM couriers WHERE courier_id = $1", [courierId]);
    }
    await pool.query("DELETE FROM users WHERE email = $1", [email]);
    await pool.end();
  }
});

test("courier-profile remediation validates, reactivates, and keeps courier counts in sync", { skip: !hasDb }, async () => {
  const cookie = await loginAs("admin@linko.test");
  const pool = createPool();
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  const freshEmail = `t86-noprofile-${stamp}@example.com`;
  let vicenteCourierId;
  let originalProfile;
  let freshUserId;

  try {
    const original = await captureVicenteProfile(pool);
    originalProfile = original;
    const vicenteId = original.user_id;
    vicenteCourierId = original.courier_id;
    assert.ok(vicenteCourierId, "Vicente has a couriers row");
    // Force the seeded soft-deleted premise no matter what earlier browser
    // sessions or failed runs left behind; cleanup restores the captured row.
    await pool.query(
      "UPDATE couriers SET is_active = false WHERE courier_id = $1",
      [vicenteCourierId],
    );

    const branch = await pool.query(
      "SELECT branch_id FROM branches WHERE is_active ORDER BY branch_id LIMIT 1",
    );

    // Validation rejections leave the seeded row untouched.
    const noPhone = await request(
      `/api/admin/users/${vicenteId}/courier-profile`,
      jsonOptions(cookie, "POST", { vehicle_type: "Van" }),
    );
    assert.equal(noPhone.status, 400, `noPhone body: ${JSON.stringify(noPhone.body)}`);
    assert.match(noPhone.body.error.message, /phone_number/);

    const noVehicle = await request(
      `/api/admin/users/${vicenteId}/courier-profile`,
      jsonOptions(cookie, "POST", { phone_number: "+63 918 000 0000" }),
    );
    assert.equal(noVehicle.status, 400, `noVehicle body: ${JSON.stringify(noVehicle.body)}`);
    assert.match(noVehicle.body.error.message, /vehicle_type/);

    const badBranch = await request(
      `/api/admin/users/${vicenteId}/courier-profile`,
      jsonOptions(cookie, "POST", {
        phone_number: "+63 918 000 0000",
        vehicle_type: "Van",
        assigned_branch_id: 999999999,
      }),
    );
    assert.equal(badBranch.status, 400);
    assert.match(badBranch.body.error.message, /active branch/);

    const nonCourier = await pool.query(
      "SELECT user_id FROM users WHERE email = 'wholesaler@linko.test'",
    );
    const wrongRole = await request(
      `/api/admin/users/${nonCourier.rows[0].user_id}/courier-profile`,
      jsonOptions(cookie, "POST", { phone_number: "+63 918 000 0000", vehicle_type: "Van" }),
    );
    assert.equal(wrongRole.status, 400);
    assert.match(wrongRole.body.error.message, /courier role/);

    // Column widths: phone_number VARCHAR(20), vehicle_type VARCHAR(30). An
    // oversized value must be a clean 400, never a PG 22001 storage error.
    const longPhone = await request(
      `/api/admin/users/${vicenteId}/courier-profile`,
      jsonOptions(cookie, "POST", { phone_number: "x".repeat(21), vehicle_type: "Van" }),
    );
    assert.equal(longPhone.status, 400, `longPhone body: ${JSON.stringify(longPhone.body)}`);
    assert.match(longPhone.body.error.message, /20 characters or fewer/);

    const longVehicle = await request(
      `/api/admin/users/${vicenteId}/courier-profile`,
      jsonOptions(cookie, "POST", { phone_number: "+63 918 000 0000", vehicle_type: "y".repeat(31) }),
    );
    assert.equal(longVehicle.status, 400, `longVehicle body: ${JSON.stringify(longVehicle.body)}`);
    assert.match(longVehicle.body.error.message, /30 characters or fewer/);

    // Unknown user ids are 404; ids beyond the 32-bit INT bound are rejected
    // by parsePositiveId before any database round-trip.
    const missingUser = await request(
      "/api/admin/users/2147483000/courier-profile",
      jsonOptions(cookie, "POST", { phone_number: "+63 918 000 0000", vehicle_type: "Van" }),
    );
    assert.equal(missingUser.status, 404);
    assert.match(missingUser.body.error.message, /not found/);

    const outOfRangeId = await request(
      "/api/admin/users/99999999999/courier-profile",
      jsonOptions(cookie, "POST", { phone_number: "+63 918 000 0000", vehicle_type: "Van" }),
    );
    assert.equal(outOfRangeId.status, 404);
    assert.match(outOfRangeId.body.error.message, /not found/);

    const unchanged = await pool.query(
      "SELECT is_active, phone_number FROM couriers WHERE courier_id = $1",
      [vicenteCourierId],
    );
    assert.equal(unchanged.rows[0].is_active, false);
    assert.equal(unchanged.rows[0].phone_number, originalProfile.phone_number);

    // An already-active courier profile is a conflict.
    const carloRow = await pool.query(
      "SELECT user_id FROM couriers WHERE full_name = 'Carlo Courier' AND is_active LIMIT 1",
    );
    const duplicate = await request(
      `/api/admin/users/${carloRow.rows[0].user_id}/courier-profile`,
      jsonOptions(cookie, "POST", { phone_number: "+63 918 000 0000", vehicle_type: "Van" }),
    );
    assert.equal(duplicate.status, 409);

    // Remediation reactivates the soft-deleted row with the supplied setup.
    const saved = await request(
      `/api/admin/users/${vicenteId}/courier-profile`,
      jsonOptions(cookie, "POST", {
        phone_number: "+63 918 555 0102",
        vehicle_type: "Van",
        assigned_branch_id: branch.rows[0].branch_id,
      }),
    );
    assert.equal(saved.status, 200);
    assert.equal(saved.body.is_active, true);
    assert.equal(saved.body.phone_number, "+63 918 555 0102");
    assert.equal(saved.body.vehicle_type, "Van");
    assert.equal(saved.body.assigned_branch_id, branch.rows[0].branch_id);

    // Search by identity: created_at DESC paging never surfaces seeded rows
    // on page one, and limit caps at 50 while the dev DB holds more users.
    const listed = await request(`/api/admin/users?q=${encodeURIComponent("courier8@linko.test")}`, {
      headers: { Cookie: cookie },
    });
    assert.equal(listed.status, 200);
    const flagged = listed.body.items.find((u) => u.user_id === vicenteId);
    assert.ok(flagged);
    assert.equal(flagged.courier_profile.is_active, true);

    // Active-courier parity: operations count equals the couriers list total.
    // (limit must come from the pagination allowlist -- 10/25/50 -- or the
    // couriers list rejects the request with 400 before counting.)
    const ops = await request("/api/admin/operations", {
      headers: { Cookie: cookie },
    });
    const couriersList = await request("/api/couriers?limit=10", {
      headers: { Cookie: cookie },
    });
    assert.equal(ops.status, 200);
    assert.equal(couriersList.status, 200);
    assert.equal(ops.body.activeCouriers, couriersList.body.pagination.total_items);

    // A second save conflicts with the now-active profile.
    const again = await request(
      `/api/admin/users/${vicenteId}/courier-profile`,
      jsonOptions(cookie, "POST", { phone_number: "+63 918 555 0102", vehicle_type: "Van" }),
    );
    assert.equal(again.status, 409);

    // A courier user without any couriers row gets one inserted.
    const hash = await pool.query(
      "SELECT password_hash FROM users WHERE email = 'courier8@linko.test'",
    );
    const insertedUser = await pool.query(
      `INSERT INTO users (username, email, full_name, password_hash, is_active)
       VALUES ($1, $2, $3, $4, true)
       RETURNING user_id`,
      [freshEmail.slice(0, 50), freshEmail, "T86 No Profile", hash.rows[0].password_hash],
    );
    freshUserId = insertedUser.rows[0].user_id;
    await pool.query(
      `INSERT INTO business_memberships (user_id, business_id, role)
       SELECT $1, business_id, 'courier' FROM businesses WHERE business_name = 'LINKO Logistics'`,
      [freshUserId],
    );

    const inserted = await request(
      `/api/admin/users/${freshUserId}/courier-profile`,
      jsonOptions(cookie, "POST", { phone_number: "+63 917 777 0001", vehicle_type: "Tricycle" }),
    );
    assert.equal(inserted.status, 200);
    assert.equal(inserted.body.is_active, true);
    const freshRow = await pool.query(
      "SELECT full_name, user_id FROM couriers WHERE user_id = $1",
      [freshUserId],
    );
    assert.equal(freshRow.rows.length, 1);
    assert.equal(freshRow.rows[0].full_name, "T86 No Profile");
  } finally {
    // Restore the row exactly as captured (including its is_active value).
    if (vicenteCourierId) {
      await pool.query(
        `UPDATE couriers
            SET is_active = $2, phone_number = $3, vehicle_type = $4, assigned_branch_id = $5
          WHERE courier_id = $1`,
        [
          vicenteCourierId,
          originalProfile?.is_active ?? false,
          originalProfile?.phone_number ?? null,
          originalProfile?.vehicle_type ?? null,
          originalProfile?.assigned_branch_id ?? null,
        ],
      );
    }
    if (freshUserId) {
      await pool.query("DELETE FROM couriers WHERE user_id = $1", [freshUserId]);
      await pool.query("DELETE FROM users WHERE user_id = $1", [freshUserId]);
    }
    await pool.end();
  }
});
