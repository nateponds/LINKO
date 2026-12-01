// Pure validators for branch contact numbers and postal codes (issue #88).
// Both mirror manual entry: the submitted formatted value is preserved in
// storage (only trimmed by the route), so validation is a shape check and
// never rewrites the caller's formatting.

// Separators callers may legitimately type around the digits.
const CONTACT_SEPARATOR_PATTERN = /[\s()+-]/g;
const DIGITS_ONLY_PATTERN = /^\d+$/;

function isSuppliedString(value) {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * Contact numbers must carry 7-15 digits once spaces, hyphens, parentheses,
 * and plus signs are stripped. Blank/absent values stay allowed - the field
 * is optional and clearing it must keep working ("" and null pass through).
 *
 * @param {string|null|undefined} value trimmed submitted value
 * @returns {{ ok: boolean } | { ok: false, error: string }}
 */
export function validateBranchContactNumber(value) {
  if (!isSuppliedString(value)) {
    return { ok: true };
  }
  const digits = value.replace(CONTACT_SEPARATOR_PATTERN, "");
  if (!DIGITS_ONLY_PATTERN.test(digits) || digits.length < 7 || digits.length > 15) {
    return {
      ok: false,
      error: "contact_number must contain 7 to 15 digits (spaces, hyphens, parentheses, and + are allowed)",
    };
  }
  return { ok: true };
}

/**
 * Postal codes must be exactly four digits when supplied (Philippine ZIP).
 * Blank/absent values stay allowed.
 *
 * @param {string|null|undefined} value trimmed submitted value
 * @returns {{ ok: boolean } | { ok: false, error: string }}
 */
export function validateBranchPostalCode(value) {
  if (!isSuppliedString(value)) {
    return { ok: true };
  }
  if (!/^\d{4}$/.test(value.trim())) {
    return { ok: false, error: "postal_code must be exactly 4 digits" };
  }
  return { ok: true };
}
