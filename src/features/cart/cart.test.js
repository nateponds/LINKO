import assert from "node:assert/strict";
import test from "node:test";
import {
  addCartLine,
  checkoutSelection,
  placeGroupOrders,
  cartStorageKey,
  clearStoredCart,
  isLocationPinError,
  readStoredCart,
  removeCartLines,
  setCartLineQuantity,
  shouldClearStoredCart,
  supplierGroups,
  writeStoredCart,
} from "./cart.js";

function memoryStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

const rice = {
  product_id: 9,
  product_name: "Rice",
  unit_price: "48.50",
  stock_quantity: 20,
  stock_status: "in_stock",
  business_id: 3,
  business_name: "North Farm",
};

test("addCartLine retains a display snapshot beyond the current product page", () => {
  const { cart, error } = addCartLine({}, rice, 3);

  assert.equal(error, null);
  assert.deepEqual(cart, {
    9: {
      product: rice,
      quantity: 3,
    },
  });
});

test("addCartLine clamps to stock and rejects out-of-stock products", () => {
  const first = addCartLine({}, rice, 50);
  assert.equal(first.cart[9].quantity, 20);

  const more = addCartLine(first.cart, rice, 1);
  assert.equal(more.cart[9].quantity, 20);

  const empty = addCartLine({}, { ...rice, product_id: 4, stock_quantity: 0, stock_status: "out_of_stock" }, 1);
  assert.equal(empty.error, "That product is out of stock.");
  assert.deepEqual(empty.cart, {});
});

test("setCartLineQuantity cannot exceed available stock", () => {
  const { cart } = addCartLine({}, { ...rice, stock_quantity: 4 }, 1);
  const next = setCartLineQuantity(cart, 9, 9);
  assert.equal(next[9].quantity, 4);
});

test("setCartLineQuantity with a fresh product raises the ceiling and refreshes the snapshot", () => {
  const { cart } = addCartLine({}, { ...rice, stock_quantity: 4 }, 4);
  const restocked = { ...rice, stock_quantity: 12, unit_price: "50.00" };
  const next = setCartLineQuantity(cart, 9, 10, restocked);
  assert.equal(next[9].quantity, 10);
  assert.equal(next[9].product.stock_quantity, 12);
  assert.equal(next[9].product.unit_price, "50.00");
  assert.notEqual(next[9].product, restocked);

  // Without a fresh product the stale snapshot still limits the line.
  assert.equal(setCartLineQuantity(cart, 9, 10)[9].quantity, 4);
});

test("setCartLineQuantity with a fresh product clamps to a lowered stock", () => {
  const { cart } = addCartLine({}, rice, 15);
  const next = setCartLineQuantity(cart, 9, 15, { ...rice, stock_quantity: 6, stock_status: "low_stock" });
  assert.equal(next[9].quantity, 6);
  assert.equal(next[9].product.stock_quantity, 6);
});

test("setCartLineQuantity removes the line when the fresh product is out of stock", () => {
  const { cart } = addCartLine({}, rice, 3);
  assert.deepEqual(setCartLineQuantity(cart, 9, 2, { ...rice, stock_quantity: 0 }), {});
  assert.deepEqual(setCartLineQuantity(cart, 9, 2, { ...rice, stock_status: "out_of_stock" }), {});
});

test("cart storage is scoped to the logged-in user and cleared on logout", () => {
  const storage = memoryStorage();
  const { cart } = addCartLine({}, rice, 2);

  assert.equal(cartStorageKey(15), "linko-cart:15");
  writeStoredCart(storage, 15, cart);
  writeStoredCart(storage, 16, {});

  assert.equal(readStoredCart(storage, 15)[9].quantity, 2);
  assert.deepEqual(readStoredCart(storage, 16), {});

  assert.equal(shouldClearStoredCart(15, null), true);
  assert.equal(shouldClearStoredCart(15, 16), false);
  clearStoredCart(storage, 15);
  assert.deepEqual(readStoredCart(storage, 15), {});
});

test("successful merchant lines leave the cart and failed merchant lines stay", () => {
  let cart = addCartLine({}, rice, 2).cart;
  cart = addCartLine(cart, {
    ...rice,
    product_id: 11,
    product_name: "Oil",
    business_id: 8,
    business_name: "South Mill",
  }, 1).cart;

  const groups = supplierGroups(cart);
  assert.deepEqual(groups.map((group) => group.businessId), ["3", "8"]);

  const remaining = removeCartLines(cart, groups[0].lines.map((line) => line.product.product_id));
  assert.deepEqual(Object.keys(remaining), ["11"]);
  assert.equal(remaining[11].product.business_name, "South Mill");
});

test("isLocationPinError recognizes the settings pin rejection", () => {
  assert.equal(isLocationPinError({ status: 409, message: "Pin your business location in Settings before placing orders" }), true);
  assert.equal(isLocationPinError({ message: "Pin your business location in Settings before placing orders" }), true);
  assert.equal(isLocationPinError({ status: 400, message: "invalid tier_id" }), false);
});

const salt = {
  product_id: 21,
  product_name: "Salt",
  unit_price: "20.00",
  stock_quantity: 5,
  stock_status: "low_stock",
  business_id: 4,
  business_name: "Coast Traders",
};

function twoSupplierCart() {
  let cart = addCartLine({}, rice, 2).cart;
  cart = addCartLine(cart, salt, 3).cart;
  return cart;
}

test("own products cannot be added and existing own lines stay out of checkout", () => {
  const cart = twoSupplierCart();
  const blocked = addCartLine(cart, rice, 1, "3");
  assert.equal(blocked.cart, cart);
  assert.match(blocked.error, /your own business/);
  assert.equal(addCartLine(cart, salt, 1, 3).error, null);

  const { selected, subtotal } = checkoutSelection(supplierGroups(cart), [], null, 3);
  assert.deepEqual(selected.map((group) => group.businessId), ["4"]);
  assert.equal(subtotal, 60);
});

test("checkout selection totals only the ticked suppliers", () => {
  const groups = supplierGroups(twoSupplierCart());
  const tier = { tier_id: 1, base_fee: "50.00" };

  const all = checkoutSelection(groups, [], tier);
  assert.equal(all.selected.length, 2);
  assert.equal(all.itemCount, 5);
  assert.equal(all.subtotal, 157);
  assert.equal(all.deliveryFee, 100);
  assert.equal(all.total, 257);

  const riceOnly = checkoutSelection(groups, [4], tier);
  assert.deepEqual(riceOnly.selected.map((group) => group.businessId), ["3"]);
  assert.equal(riceOnly.itemCount, 2);
  assert.equal(riceOnly.subtotal, 97);
  assert.equal(riceOnly.deliveryFee, 50);
  assert.equal(riceOnly.total, 147);

  const none = checkoutSelection(groups, ["3", "4"], tier);
  assert.equal(none.selected.length, 0);
  assert.equal(none.total, 0);
});

test("checkout selection ignores stock problems in unticked suppliers", () => {
  const cart = twoSupplierCart();
  cart["21"] = { ...cart["21"], quantity: 9 };
  const groups = supplierGroups(cart);
  assert.equal(checkoutSelection(groups, [], null).blocker, "Salt only has 5 available.");
  assert.equal(checkoutSelection(groups, ["4"], null).blocker, null);
});

test("partial checkout keeps failed groups and stops on a missing pin", async () => {
  const groups = supplierGroups(twoSupplierCart());
  const sent = [];
  const result = await placeGroupOrders(groups, {
    tierId: 2,
    placeOrder: async (body) => {
      sent.push(body);
      if (body.items[0].product_id === 21) {
        throw Object.assign(new Error("Out of stock"), { status: 400 });
      }
      return { order_id: 70, status: "pending", total: "147.00" };
    },
  });
  assert.deepEqual(sent.map((body) => body.tier_id), [2, 2]);
  assert.deepEqual(result.placed.map((order) => order.orderId), [70]);
  assert.deepEqual(result.failed.map((order) => [order.businessId, order.status]), [["4", 400]]);
  assert.deepEqual(result.placedProductIds, [9]);
  assert.equal(result.pinError, null);

  let calls = 0;
  const pinned = await placeGroupOrders(groups, {
    tierId: 2,
    placeOrder: async () => {
      calls += 1;
      throw Object.assign(new Error("Pin your business location first."), { status: 409 });
    },
  });
  assert.equal(calls, 1);
  assert.equal(pinned.pinError, "Pin your business location first.");
  assert.deepEqual(pinned.placedProductIds, []);
});
