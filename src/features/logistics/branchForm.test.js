import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_BRANCH, branchFieldErrors, branchProblems, fieldErrorsFromApi } from "./branchForm.js";

test("branchFieldErrors accepts formatted and plain Philippine contact numbers", () => {
  assert.deepEqual(branchFieldErrors({ ...EMPTY_BRANCH, contact_number: "+63 917-000-8008" }), {});
  assert.deepEqual(branchFieldErrors({ ...EMPTY_BRANCH, contact_number: "(02) 8123-4567" }), {});
  assert.deepEqual(branchFieldErrors({ ...EMPTY_BRANCH, contact_number: "09170008008" }), {});
});

test("branchFieldErrors bounds contact numbers to 7-15 digits", () => {
  assert.deepEqual(branchFieldErrors({ contact_number: "2345678" }), {}, "7 digits is the minimum");
  assert.deepEqual(branchFieldErrors({ contact_number: "123456789012345" }), {}, "15 digits is the maximum");
  assert.ok(branchFieldErrors({ contact_number: "234567" }).contact_number);
  assert.ok(branchFieldErrors({ contact_number: "1234567890123456" }).contact_number);
  assert.match(
    branchFieldErrors({ contact_number: "123456" }).contact_number,
    /7 to 15 digits/,
  );
});

test("branchFieldErrors rejects values with no valid phone digits", () => {
  const errors = branchFieldErrors({ contact_number: "not-a-phone" });
  assert.ok(errors.contact_number);
  assert.doesNotMatch(errors.contact_number, /required/);
});

test("branchFieldErrors requires exactly four postal digits and allows blank", () => {
  assert.deepEqual(branchFieldErrors({ postal_code: "6000" }), {});
  assert.match(branchFieldErrors({ postal_code: "badzip" }).postal_code, /exactly 4 digits/);
  assert.match(branchFieldErrors({ postal_code: "60001" }).postal_code, /exactly 4 digits/);
  assert.deepEqual(branchFieldErrors({ postal_code: "" }), {});
  assert.deepEqual(branchFieldErrors({}), {});
});

test("branchFieldErrors stays non-throwing on malformed forms", () => {
  assert.deepEqual(branchFieldErrors(null), {});
  assert.deepEqual(branchFieldErrors(undefined), {});
  assert.deepEqual(
    branchFieldErrors({ contact_number: "   ", postal_code: 1234 }),
    {},
    "non-string values are left to the backend type check",
  );
});

test("fieldErrorsFromApi maps backend field messages and ignores other text", () => {
  const contactMessage = "contact_number must contain 7 to 15 digits (spaces, hyphens, parentheses, and + are allowed)";
  assert.deepEqual(fieldErrorsFromApi(contactMessage), { contact_number: contactMessage });
  assert.deepEqual(fieldErrorsFromApi("postal_code must be exactly 4 digits"), { postal_code: "postal_code must be exactly 4 digits" });
  assert.deepEqual(fieldErrorsFromApi("branch_name is required"), {});
  assert.deepEqual(fieldErrorsFromApi(undefined), {});
});

test("branchProblems still guards the required fields", () => {
  assert.deepEqual(
    branchProblems({ ...EMPTY_BRANCH, branch_name: "A", contact_number: "09170008008", province: "Cebu", city_municipality: "Cebu City" }),
    [],
  );
  assert.ok(branchProblems({}).length >= 4);
});
