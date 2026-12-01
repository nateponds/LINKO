import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import createApp from "./app.js";

// Focused suite for the admin users Active/Inactive filter and the existing
// businesses type/verification filters (issue #85). DB-backed, so gated the
// same way as app.test.js.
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

test("admin users is_active filter rejects unauthenticated requests", async () => {
  const response = await request("/api/admin/users?is_active=true");

  assert.equal(response.status, 401);
  assert.match(response.body.error.message, /authentication required/i);
});

test("non-admin cannot filter the admin users list", { skip: !hasDb }, async () => {
  const cookie = await loginAs("wholesaler@linko.test");
  const response = await request("/api/admin/users?is_active=true", {
    headers: { Cookie: cookie },
  });

  assert.equal(response.status, 403);
  assert.match(response.body.error.message, /forbidden/i);
});

test("is_active filter returns only matching users", { skip: !hasDb }, async () => {
  const adminCookie = await loginAs("admin@linko.test");
  const { createPool } = await import("./db.js");
  const pool = createPool();
  const activeEmail = `active-filter-${Date.now()}@example.com`;
  const inactiveEmail = `inactive-filter-${Date.now()}@example.com`;

  try {
    // Purpose-made accounts on both sides of the filter so the assertions hold
    // regardless of seed size or created_at order (newest first pagination).
    await pool.query(
      `INSERT INTO users (username, email, full_name, password_hash, is_active)
       VALUES ($1, $1, 'Active Filter User', 'x', TRUE),
              ($2, $2, 'Inactive Filter User', 'x', FALSE)`,
      [activeEmail, inactiveEmail],
    );

    const active = await request("/api/admin/users?is_active=true&limit=50", {
      headers: { Cookie: adminCookie },
    });
    assert.equal(active.status, 200);
    assert.ok(active.body.items.every((user) => user.is_active === true));
    assert.ok(active.body.items.some((user) => user.email === activeEmail));
    assert.ok(!active.body.items.some((user) => user.email === inactiveEmail));

    const inactive = await request("/api/admin/users?is_active=false&limit=50", {
      headers: { Cookie: adminCookie },
    });
    assert.equal(inactive.status, 200);
    assert.ok(inactive.body.items.every((user) => user.is_active === false));
    assert.ok(inactive.body.items.some((user) => user.email === inactiveEmail));
    assert.ok(!inactive.body.items.some((user) => user.email === activeEmail));

    // Missing param still means no filter: both cohorts appear.
    const unfiltered = await request("/api/admin/users?limit=50", {
      headers: { Cookie: adminCookie },
    });
    assert.equal(unfiltered.status, 200);
    assert.ok(unfiltered.body.items.some((user) => user.email === activeEmail));
    assert.ok(unfiltered.body.items.some((user) => user.email === inactiveEmail));
  } finally {
    await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [
      [activeEmail, inactiveEmail],
    ]);
    await pool.end();
  }
});

test("repeated or invalid is_active values are rejected", { skip: !hasDb }, async () => {
  const adminCookie = await loginAs("admin@linko.test");

  const repeated = await request("/api/admin/users?is_active=true&is_active=false", {
    headers: { Cookie: adminCookie },
  });
  assert.equal(repeated.status, 400);
  assert.match(repeated.body.error.message, /single string/i);

  const invalid = await request("/api/admin/users?is_active=yes", {
    headers: { Cookie: adminCookie },
  });
  assert.equal(invalid.status, 400);
  assert.match(invalid.body.error.message, /must be true or false/i);
});

test("business type and verification filters still work", { skip: !hasDb }, async () => {
  const adminCookie = await loginAs("admin@linko.test");

  const wholesalers = await request("/api/admin/businesses?type=wholesaler&limit=50", {
    headers: { Cookie: adminCookie },
  });
  assert.equal(wholesalers.status, 200);
  assert.ok(wholesalers.body.items.length > 0, "expected seeded wholesalers");
  assert.ok(wholesalers.body.items.every((b) => b.business_type === "wholesaler"));

  const combined = await request(
    "/api/admin/businesses?type=wholesaler&is_verified=false&limit=50",
    { headers: { Cookie: adminCookie } },
  );
  assert.equal(combined.status, 200);
  assert.ok(
    combined.body.items.every(
      (b) => b.business_type === "wholesaler" && b.is_verified === false,
    ),
  );

  const unknownType = await request("/api/admin/businesses?type=nonsense", {
    headers: { Cookie: adminCookie },
  });
  assert.equal(unknownType.status, 400);

  const repeatedVerified = await request(
    "/api/admin/businesses?is_verified=true&is_verified=false",
    { headers: { Cookie: adminCookie } },
  );
  assert.equal(repeatedVerified.status, 400);
  assert.match(repeatedVerified.body.error.message, /single string/i);
});
