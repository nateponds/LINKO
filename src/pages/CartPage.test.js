import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("cart checkout bar uses shared Button with a 44px touch target on narrow screens", async () => {
  const [page, styles] = await Promise.all([
    readFile(new URL("./CartPage.jsx", import.meta.url), "utf8"),
    readFile(new URL("./CartPage.css", import.meta.url), "utf8"),
  ]);

  const checkoutBar = page.match(/<div className="cart-checkout-bar">[\s\S]*?<\/Button>/)?.[0] ?? "";
  assert.match(checkoutBar, /<Button\b/);
  assert.match(
    styles,
    /@media \(max-width: 600px\)\s*\{\s*\.cart-checkout-bar \.ui-btn\s*\{\s*min-height: 44px;/,
  );
});
