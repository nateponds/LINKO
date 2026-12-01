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
  return response.setCookie.split(";")[0];
}

function jsonOptions(cookie, method, body) {
  return {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  };
}

async function createBranch(cookie, stamp, overrides = {}) {
  return request("/api/branches", jsonOptions(cookie, "POST", {
    branch_name: `T88 Branch ${stamp}`,
    contact_number: "+639170008008",
    province: "Cebu",
    city_municipality: "Cebu City",
    barangay: "Lahug",
    street_address: `T88 Street ${stamp}`,
    postal_code: "6000",
    latitude: "10.3283",
    longitude: "123.8988",
    ...overrides,
  }));
}

async function removeBranchFixture(pool, branchId, addressId) {
  if (branchId) {
    await pool.query("DELETE FROM branches WHERE branch_id = $1", [branchId]);
  }
  if (addressId) {
    await pool.query("DELETE FROM addresses WHERE address_id = $1", [addressId]);
  }
}

async function loadBranchRow(pool, branchId) {
  const { rows } = await pool.query(
    `SELECT b.branch_name, b.contact_number, a.postal_code
       FROM branches b
       JOIN addresses a ON a.address_id = b.address_id
      WHERE b.branch_id = $1`,
    [branchId],
  );
  return rows[0];
}

test("invalid contact number and postal code are rejected on branch create without side effects", { skip: !hasDb }, async () => {
  const cookie = await loginAs("logistics@linko.test");
  const pool = createPool();
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

  try {
    const badContact = await createBranch(cookie, stamp, { contact_number: "not-a-phone" });
    assert.equal(badContact.status, 400);
    assert.match(badContact.body.error.message, /contact_number/);

    const badPostal = await createBranch(cookie, stamp, { postal_code: "badzip" });
    assert.equal(badPostal.status, 400);
    assert.match(badPostal.body.error.message, /postal_code/);

    const orphanBranches = await pool.query(
      "SELECT 1 FROM branches WHERE branch_name = $1",
      [`T88 Branch ${stamp}`],
    );
    assert.equal(orphanBranches.rowCount, 0);
    const orphanAddresses = await pool.query(
      "SELECT 1 FROM addresses WHERE street_address = $1",
      [`T88 Street ${stamp}`],
    );
    assert.equal(orphanAddresses.rowCount, 0);
  } finally {
    await pool.end();
  }
});

test("invalid contact number and postal code are rejected on branch edit and leave the record unchanged", { skip: !hasDb }, async () => {
  const cookie = await loginAs("logistics@linko.test");
  const pool = createPool();
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  let branchId;
  let addressId;

  try {
    const created = await createBranch(cookie, stamp);
    assert.equal(created.status, 201);
    branchId = created.body.branch_id;
    addressId = created.body.address_id;

    const badContact = await request(`/api/branches/${branchId}`, jsonOptions(cookie, "PATCH", {
      contact_number: "not-a-phone",
    }));
    assert.equal(badContact.status, 400);
    assert.match(badContact.body.error.message, /contact_number/);

    const badPostal = await request(`/api/branches/${branchId}`, jsonOptions(cookie, "PATCH", {
      postal_code: "badzip",
    }));
    assert.equal(badPostal.status, 400);
    assert.match(badPostal.body.error.message, /postal_code/);

    const row = await loadBranchRow(pool, branchId);
    assert.equal(row.contact_number, "+639170008008");
    assert.equal(row.postal_code, "6000");
    assert.equal(row.branch_name, `T88 Branch ${stamp}`);
  } finally {
    await removeBranchFixture(pool, branchId, addressId);
    await pool.end();
  }
});

test("formatted contact numbers are accepted, preserved verbatim, and bounded by digit count", { skip: !hasDb }, async () => {
  const cookie = await loginAs("logistics@linko.test");
  const pool = createPool();
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  const createdIds = [];

  async function createTracked(overrides) {
    const response = await createBranch(cookie, `${stamp}-${createdIds.length}`, overrides);
    createdIds.push({ branchId: response.body?.branch_id, addressId: response.body?.address_id });
    return response;
  }

  try {
    const formatted = await createTracked({ contact_number: "+63 917-000-8008" });
    assert.equal(formatted.status, 201);
    assert.equal(formatted.body.contact_number, "+63 917-000-8008");

    const minimum = await createTracked({ contact_number: "2345678" });
    assert.equal(minimum.status, 201);
    assert.equal(minimum.body.contact_number, "2345678");

    const maximum = await createTracked({ contact_number: "123456789012345" });
    assert.equal(maximum.status, 201);

    const tooFew = await createTracked({ contact_number: "123456" });
    assert.equal(tooFew.status, 400);
    assert.match(tooFew.body.error.message, /7 to 15 digits/);

    const tooMany = await createTracked({ contact_number: "1234567890123456" });
    assert.equal(tooMany.status, 400);
    assert.match(tooMany.body.error.message, /7 to 15 digits/);

    const branchId = createdIds[0].branchId;
    const reparenthesized = await request(`/api/branches/${branchId}`, jsonOptions(cookie, "PATCH", {
      contact_number: "(02) 8123-4567",
    }));
    assert.equal(reparenthesized.status, 200);
    assert.equal(reparenthesized.body.contact_number, "(02) 8123-4567");

    const cleared = await request(`/api/branches/${branchId}`, jsonOptions(cookie, "PATCH", {
      contact_number: null,
    }));
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.contact_number, null);
  } finally {
    for (const ids of createdIds) {
      await removeBranchFixture(pool, ids.branchId, ids.addressId);
    }
    await pool.end();
  }
});

test("plain branch create and edit happy paths keep working alongside the new validation", { skip: !hasDb }, async () => {
  const cookie = await loginAs("logistics@linko.test");
  const pool = createPool();
  const stamp = `${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  let branchId;
  let addressId;

  try {
    const created = await createBranch(cookie, stamp, {
      contact_number: "09170008008",
      postal_code: "6000",
    });
    assert.equal(created.status, 201);
    branchId = created.body.branch_id;
    addressId = created.body.address_id;

    const updated = await request(`/api/branches/${branchId}`, jsonOptions(cookie, "PATCH", {
      branch_name: `T88 Updated ${stamp}`,
      contact_number: "09171112222",
      postal_code: "6014",
    }));
    assert.equal(updated.status, 200);
    assert.equal(updated.body.branch_name, `T88 Updated ${stamp}`);
    assert.equal(updated.body.contact_number, "09171112222");
    assert.equal(updated.body.postal_code, "6014");
  } finally {
    await removeBranchFixture(pool, branchId, addressId);
    await pool.end();
  }
});
