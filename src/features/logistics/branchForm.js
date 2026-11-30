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

export function branchPayload(form) {
  const { latitude, longitude, ...address } = form;
  const body = Object.fromEntries(Object.entries(address).map(([field, value]) => [field, trimmed(value)]));
  return {
    ...body,
    latitude: trimmed(latitude) === "" ? null : Number(latitude),
    longitude: trimmed(longitude) === "" ? null : Number(longitude),
  };
}
