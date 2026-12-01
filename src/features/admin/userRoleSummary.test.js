import assert from "node:assert/strict";
import test from "node:test";
import { userRoleSummary } from "./userRoleSummary.js";

test("global admins show their global role, not memberships", () => {
  assert.equal(
    userRoleSummary({ global_role: "platform_admin", memberships: [] }),
    "Platform Admin",
  );
});

test("single memberships format as Role · Business Name", () => {
  assert.equal(
    userRoleSummary({
      global_role: null,
      memberships: [{ business_id: 2, business_name: "LINKO Logistics", role: "courier" }],
    }),
    "Courier · LINKO Logistics",
  );
});

test("multi-business users list every membership in API order", () => {
  const memberships = [
    { business_id: 1, business_name: "Cebu Fresh Wholesale", role: "wholesaler" },
    { business_id: 5, business_name: "Manila Mart", role: "buyer" },
  ];
  assert.equal(
    userRoleSummary({ global_role: null, memberships }),
    "Wholesaler · Cebu Fresh Wholesale, Buyer · Manila Mart",
  );
});

test("users without memberships fall back to a dash", () => {
  assert.equal(userRoleSummary({ global_role: null, memberships: [] }), "-");
  assert.equal(userRoleSummary({ global_role: null }), "-");
});

test("malformed inputs stay non-throwing", () => {
  assert.equal(userRoleSummary(null), "-");
  assert.equal(userRoleSummary(undefined), "-");
  assert.equal(userRoleSummary({}), "-");
  assert.equal(
    userRoleSummary({ global_role: null, memberships: [{ role: "buyer" }] }),
    "Buyer · Business",
  );
  assert.equal(
    userRoleSummary({ global_role: null, memberships: [{ business_name: "Solo Mart" }] }),
    "Member · Solo Mart",
  );
});
