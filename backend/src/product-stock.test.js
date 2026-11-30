import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import createApp from "./app.js";
import { createPool } from "./db.js";

const hasDb = Boolean(process.env.DATABASE_URL);

async function request(path, options) {
  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, resolve));

  try {
    const { port } = server.address();
    const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
    const setCookie = response.headers.get("set-cookie");
    const text = await response.text();
    return {
      body: text ? JSON.parse(text) : null,
      status: response.status,
      setCookie,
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

function sendJson(path, cookie, method, body) {
  return request(path, {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
}

async function listSkus(cookie, stockStatus) {
  const response = await request(`/api/products?stock_status=${stockStatus}&limit=50`, {
    headers: { Cookie: cookie },
  });
  assert.equal(response.status, 200);
  return response.body.items.map((item) => item.sku);
}

test("products stock_status filter validation is unchanged", async () => {
  const response = await request("/api/products?stock_status=unknown");
  assert.equal(response.status, 401);
});

test("stock_status=attention selects the active 0-10 restocking cohort and preserves other filters", { skip: !hasDb }, async () => {
  const cookie = await loginAs("wholesaler@linko.test");
  const pool = createPool();
  const unique = `PSTOCK-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const skus = {
    zero: `${unique}-0`,
    nine: `${unique}-9`,
    ten: `${unique}-10`,
    eleven: `${unique}-11`,
  };
  const productIds = [];

  try {
    for (const [key, quantity] of [["zero", 0], ["nine", 9], ["ten", 10], ["eleven", 11]]) {
      const sku = skus[key];
      const created = await sendJson("/api/products", cookie, "POST", {
        product_name: sku,
        sku,
        unit_price: 1.25,
        stock_quantity: quantity,
      });
      assert.equal(created.status, 201, `POST /api/products failed for ${sku}`);
      productIds.push(created.body.product_id);
    }

    // attention mirrors the dashboard restocking cohort: 0, 9, and 10 in; 11 out.
    const attention = await listSkus(cookie, "attention");
    assert.ok(attention.includes(skus.zero), "attention includes zero-stock products");
    assert.ok(attention.includes(skus.nine), "attention includes 9-unit products");
    assert.ok(attention.includes(skus.ten), "attention includes 10-unit products");
    assert.ok(!attention.includes(skus.eleven), "attention excludes 11-unit products");

    // Existing derived statuses keep their boundaries.
    const outOfStock = await listSkus(cookie, "out_of_stock");
    assert.ok(outOfStock.includes(skus.zero), "out_of_stock includes zero-stock products");
    assert.ok(!outOfStock.includes(skus.nine) && !outOfStock.includes(skus.ten) && !outOfStock.includes(skus.eleven), "out_of_stock excludes 1+ units");

    const lowStock = await listSkus(cookie, "low_stock");
    assert.ok(lowStock.includes(skus.nine) && lowStock.includes(skus.ten), "low_stock includes 1-10 units");
    assert.ok(!lowStock.includes(skus.zero) && !lowStock.includes(skus.eleven), "low_stock excludes 0 and 11+ units");

    const inStock = await listSkus(cookie, "in_stock");
    assert.ok(inStock.includes(skus.eleven), "in_stock includes 11+ units");
    assert.ok(!inStock.includes(skus.zero) && !inStock.includes(skus.nine) && !inStock.includes(skus.ten), "in_stock excludes 0-10 units");

    // Soft-deleting (owner DELETE) one low-stock product hides it from attention
    // even though the owner normally sees their own removed products.
    const removed = await request(`/api/products/${productIds[1]}`, {
      method: "DELETE",
      headers: { Cookie: cookie },
    });
    assert.equal(removed.status, 204);

    const attentionAfterDelete = await listSkus(cookie, "attention");
    assert.ok(!attentionAfterDelete.includes(skus.nine), "attention excludes soft-deleted products for their owner");
    assert.ok(attentionAfterDelete.includes(skus.zero) && attentionAfterDelete.includes(skus.ten), "attention keeps remaining cohort members");
  } finally {
    for (const productId of productIds) {
      await pool.query("DELETE FROM products WHERE product_id = $1", [productId]);
    }
    await pool.end();
  }
});
