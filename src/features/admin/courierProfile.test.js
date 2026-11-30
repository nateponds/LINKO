import assert from "node:assert/strict";
import test from "node:test";
import {
  courierProfileErrorsFromApi,
  courierProfilePayload,
  courierProfileProblems,
  missingCourierProfile,
} from "./courierProfile.js";

const flaggedUser = {
  user_id: 8,
  is_active: true,
  global_role: null,
  memberships: [{ role: "courier", business_name: "LINKO Logistics" }],
  courier_profile: { courier_id: 3, is_active: false, phone_number: "0917 000 0008", vehicle_type: "Motorcycle", assigned_branch_id: 2 },
};

test("flags active courier users whose profile is missing or soft-deleted", () => {
  assert.equal(missingCourierProfile(flaggedUser), true);
  assert.equal(
    missingCourierProfile({ ...flaggedUser, courier_profile: null }),
    true,
    "no couriers row at all is also missing",
  );
});

test("does not flag admins, inactive users, or non-courier roles", () => {
  assert.equal(
    missingCourierProfile({ ...flaggedUser, global_role: "platform_admin" }),
    false,
    "platform admins are never flagged",
  );
  assert.equal(missingCourierProfile({ ...flaggedUser, is_active: false }), false);
  assert.equal(
    missingCourierProfile({
      ...flaggedUser,
      memberships: [{ role: "logistics_coordinator" }],
    }),
    false,
  );
  assert.equal(
    missingCourierProfile({ ...flaggedUser, memberships: [{ role: "buyer" }] }),
    false,
  );
});

test("an active courier profile clears the flag", () => {
  assert.equal(
    missingCourierProfile({
      ...flaggedUser,
      courier_profile: { ...flaggedUser.courier_profile, is_active: true },
    }),
    false,
  );
});

test("malformed inputs stay non-throwing", () => {
  assert.equal(missingCourierProfile(null), false);
  assert.equal(missingCourierProfile({}), false);
  assert.equal(missingCourierProfile({ is_active: true, memberships: "nope" }), false);
});

test("courierProfileProblems requires phone and vehicle", () => {
  assert.deepEqual(courierProfileProblems({ phone_number: "  ", vehicle_type: "" }), {
    phone_number: "Phone number is required.",
    vehicle_type: "Vehicle type is required.",
  });
  assert.deepEqual(
    courierProfileProblems({ phone_number: "+63 918 555 0102", vehicle_type: "Van" }),
    {},
  );
  assert.deepEqual(courierProfileProblems(null), {
    phone_number: "Phone number is required.",
    vehicle_type: "Vehicle type is required.",
  });
  assert.deepEqual(
    courierProfileProblems({ phone_number: 1234, vehicle_type: "Van" }),
    { phone_number: "Phone number is required." },
    "non-string values are rejected, not stringified",
  );
});

test("courierProfilePayload trims values and drops empty branches", () => {
  assert.deepEqual(
    courierProfilePayload({
      phone_number: " +63 918 555 0102 ",
      vehicle_type: " Van ",
      assigned_branch_id: "4",
    }),
    { phone_number: "+63 918 555 0102", vehicle_type: "Van", assigned_branch_id: 4 },
  );
  assert.deepEqual(
    courierProfilePayload({ phone_number: "0917", vehicle_type: "Van", assigned_branch_id: "" }),
    { phone_number: "0917", vehicle_type: "Van", assigned_branch_id: null },
  );
  assert.deepEqual(courierProfilePayload(null), {
    phone_number: "",
    vehicle_type: "",
    assigned_branch_id: null,
  });
});

test("courierProfileErrorsFromApi maps backend field messages and ignores other text", () => {
  assert.deepEqual(courierProfileErrorsFromApi("phone_number is required"), {
    phone_number: "phone_number is required",
  });
  assert.deepEqual(
    courierProfileErrorsFromApi("assigned_branch_id must reference an active branch"),
    { assigned_branch_id: "assigned_branch_id must reference an active branch" },
  );
  assert.deepEqual(courierProfileErrorsFromApi("This user already has an active courier profile."), {});
  assert.deepEqual(courierProfileErrorsFromApi(undefined), {});
});
