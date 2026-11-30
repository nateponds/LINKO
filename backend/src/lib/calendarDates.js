import { createHttpError } from "./httpErrors.js";

// Shared YYYY-MM-DD calendar-date validation for query params and body fields.
// Absent values pass through as undefined (or 400 when required), explicitly
// empty optional values become null, and valid dates are returned unchanged so
// callers can feed the original string into a Postgres `::date` cast.
export function parseCalendarDate(value, label, { required = false } = {}) {
  if (value === undefined) {
    if (required) throw createHttpError(400, `${label} is required`);
    return undefined;
  }
  if (value === null || value === "") {
    if (required) throw createHttpError(400, `${label} is required`);
    return null;
  }
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw createHttpError(400, `${label} must use YYYY-MM-DD format`);
  }

  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) {
    throw createHttpError(400, `${label} must be a valid calendar date`);
  }
  return value;
}

// SQL for the Philippine calendar date of a TIMESTAMP (no time zone) column.
// Such columns hold the DB session's wall-clock time (UTC in production and
// CI), so convert from the session zone first; a bare
// AT TIME ZONE 'Asia/Manila' would read the stored value as Manila time.
// `column` must be a trusted identifier, never user input.
export function manilaDaySql(column) {
  return `(${column} AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'Asia/Manila')::date`;
}
