export const EMPTY_PIN = { latitude: "", longitude: "" };
export const EMPTY_BRANCH = { branch_name: "", contact_number: "", province: "", city_municipality: "", barangay: "", street_address: "", postal_code: "", ...EMPTY_PIN };

function trimmed(value) {
  return String(value ?? "").trim();
}

export function branchProblems(form) {
  const problems = [];
  if (!trimmed(form.branch_name)) problems.push("Branch name is required.");
  if (!trimmed(form.contact_number)) problems.push("Contact number is required.");
  if (!trimmed(form.province)) problems.push("Province is required.");
  if (!trimmed(form.city_municipality)) problems.push("City or municipality is required.");
  const lat = trimmed(form.latitude);
  const lng = trimmed(form.longitude);
  if ((lat === "") !== (lng === "")) problems.push("Provide both latitude and longitude, or neither.");
  return problems;
}

// Client mirror of backend/src/services/branchContactValidation.js (issue #88):
// keep the rules in sync so the two surfaces reject the same values. Only
// non-blank string values are checked - blank stays the "no value" case, and
// non-string values are left to the backend's stricter type check, whose
// field-specific 400 message maps back through fieldErrorsFromApi.
const CONTACT_SEPARATOR_PATTERN = /[\s()+-]/g;

function suppliedText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function branchFieldErrors(form) {
  const errors = {};
  const contact = suppliedText(form?.contact_number);
  if (contact !== "") {
    const digits = contact.replace(CONTACT_SEPARATOR_PATTERN, "");
    if (!/^\d+$/.test(digits) || digits.length < 7 || digits.length > 15) {
      errors.contact_number = "Contact number must contain 7 to 15 digits (spaces, hyphens, parentheses, and + are allowed).";
    }
  }
  const postal = suppliedText(form?.postal_code);
  if (postal !== "" && !/^\d{4}$/.test(postal)) {
    errors.postal_code = "Postal code must be exactly 4 digits.";
  }
  return errors;
}

// Maps a backend 400 message back onto the matching form field so API
// rejections surface under the input that caused them instead of only in
// the form-level banner.
export function fieldErrorsFromApi(message) {
  if (typeof message !== "string") return {};
  const fieldErrors = {};
  if (/contact_number/i.test(message)) fieldErrors.contact_number = message;
  if (/postal_code/i.test(message)) fieldErrors.postal_code = message;
  return fieldErrors;
}

export function branchPayload(form) {
  const { latitude, longitude, ...address } = form;
  const body = Object.fromEntries(Object.entries(address).map(([field, value]) => [field, trimmed(value)]));
  return {
    ...body,
    latitude: trimmed(latitude) === "" ? null : Number(latitude),
    longitude: trimmed(longitude) === "" ? null : Number(longitude),
  };
}
