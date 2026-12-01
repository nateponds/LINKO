import assert from "node:assert/strict";
import test from "node:test";
import { buildAdminListPath } from "./adminPagination.js";

test("buildAdminListPath sends the current page, limit, and non-empty search", () => {
  assert.equal(
    buildAdminListPath("/api/admin/users", { page: 3, limit: 25, q: "  jane  " }),
    "/api/admin/users?page=3&limit=25&q=jane",
  );
});

test("buildAdminListPath omits an empty search term", () => {
  assert.equal(
    buildAdminListPath("/api/admin/businesses", { page: 1, limit: 10, q: "   " }),
    "/api/admin/businesses?page=1&limit=10",
  );
});

test("buildAdminListPath serializes business drilldown filters", () => {
  assert.equal(
    buildAdminListPath("/api/admin/businesses", {
      page: 2,
      limit: 10,
      q: "",
      filters: { type: "buyer", is_verified: "false" },
    }),
    "/api/admin/businesses?page=2&limit=10&type=buyer&is_verified=false",
  );
});

test("buildAdminListPath serializes the analytics window bounds", () => {
  assert.equal(
    buildAdminListPath("/api/admin/businesses", {
      page: 1,
      limit: 10,
      filters: { from: "2026-11-01", to: "2026-11-30" },
    }),
    "/api/admin/businesses?page=1&limit=10&from=2026-11-01&to=2026-11-30",
  );
});

test("buildAdminListPath omits undefined and empty filter values", () => {
  assert.equal(
    buildAdminListPath("/api/admin/businesses", {
      page: 1,
      limit: 10,
      filters: { type: undefined, is_verified: "", from: "2026-11-01", to: undefined },
    }),
    "/api/admin/businesses?page=1&limit=10&from=2026-11-01",
  );
});
