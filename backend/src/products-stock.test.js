import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import createApp from "./app.js";
import { getPool } from "./db.js";

test("product stock rejects invalid writes and accepts the PostgreSQL integer boundaries", {
  skip: !process.env.DATABASE_URL,
}, async (t) => {
  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const sku = `STOCK-${randomUUID()}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    const pool = getPool();
    try {
      await pool.query("DELETE FROM products WHERE sku = $1", [sku]);
    } finally {
      await pool.end();
    }
  });

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "wholesaler@linko.test", password: "Password123!" }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  await login.json();

  async function request(path, method, body) {
    const response = await fetch(baseUrl + path, {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  const product = { product_name: "Stock boundary product", sku, unit_price: 10 };
  const invalidQuantities = [2_147_483_648, "2147483648", -1, 1.5, true, [7]];
  for (const quantity of invalidQuantities) {
    const invalid = await request("/api/products", "POST", { ...product, stock_quantity: quantity });
    assert.equal(invalid.status, 400, JSON.stringify(quantity));
    assert.match(invalid.body.error.message, /stock_quantity.*2,147,483,647/);
  }
  const afterRejectedCreates = await request(`/api/products?q=${sku}`, "GET");
  assert.equal(afterRejectedCreates.status, 200);
  assert.equal(afterRejectedCreates.body.pagination.total_items, 0);

  const created = await request("/api/products", "POST", { ...product, stock_quantity: 2_147_483_647 });
  assert.equal(created.status, 201);
  assert.equal(created.body.stock_quantity, 2_147_483_647);
  const productPath = `/api/products/${created.body.product_id}`;

  for (const quantity of invalidQuantities) {
    const invalid = await request(productPath, "PATCH", { product_name: "Rejected rename", stock_quantity: quantity });
    assert.equal(invalid.status, 400, JSON.stringify(quantity));
    assert.match(invalid.body.error.message, /stock_quantity.*2,147,483,647/);
  }
  const saved = await request(productPath, "GET");
  assert.equal(saved.status, 200);
  assert.equal(saved.body.product_name, product.product_name);
  assert.equal(saved.body.stock_quantity, 2_147_483_647);

  const adjusted = await request(productPath, "PATCH", { stock_quantity: 0 });
  assert.equal(adjusted.status, 200);
  assert.equal(adjusted.body.stock_quantity, 0);
});
