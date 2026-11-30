// Detection + payload shaping for the "Missing courier profile" flag
// (issue #86). A user is flagged only when they are active, hold the courier
// business role, and have no ACTIVE couriers row (missing or soft-deleted).
// Platform admins hold no memberships (migration 027) and coordinators,
// buyers, and wholesalers lack the courier role, so none of them are flagged.

export function missingCourierProfile(user) {
  if (!user || user.is_active !== true) return false;
  if (user.global_role) return false;
  const memberships = Array.isArray(user.memberships) ? user.memberships : [];
  if (!memberships.some((membership) => membership?.role === "courier")) {
    return false;
  }
  return !user.courier_profile || user.courier_profile.is_active !== true;
}

// Client mirror of the backend POST /api/admin/users/:id/courier-profile
// validation: phone_number and vehicle_type are required trimmed non-empty
// strings; assigned_branch_id is optional ("" means "no branch").
export function courierProfileProblems(form) {
  const problems = {};
  const phoneNumber = typeof form?.phone_number === "string" ? form.phone_number.trim() : "";
  const vehicleType = typeof form?.vehicle_type === "string" ? form.vehicle_type.trim() : "";
  if (phoneNumber === "") {
    problems.phone_number = "Phone number is required.";
  }
  if (vehicleType === "") {
    problems.vehicle_type = "Vehicle type is required.";
  }
  return problems;
}

export function courierProfilePayload(form) {
  const branchId = Number(form?.assigned_branch_id);
  return {
    phone_number: typeof form?.phone_number === "string" ? form.phone_number.trim() : "",
    vehicle_type: typeof form?.vehicle_type === "string" ? form.vehicle_type.trim() : "",
    assigned_branch_id: Number.isInteger(branchId) && branchId > 0 ? branchId : null,
  };
}

// Maps backend field validation messages (which name the field) onto the
// setup form so server-side rejections render under the inputs.
export function courierProfileErrorsFromApi(message) {
  if (typeof message !== "string") return {};
  if (/phone_number/i.test(message)) return { phone_number: message };
  if (/vehicle_type/i.test(message)) return { vehicle_type: message };
  if (/assigned_branch_id/i.test(message)) return { assigned_branch_id: message };
  return {};
}
