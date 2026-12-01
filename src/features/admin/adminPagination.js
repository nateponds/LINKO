import { buildListPath } from "../../lib/pagination.js";

// Builds a paginated admin list URL. `filters` carries the business drilldown
// params (type, is_verified, from, to) used by the analytics deep links;
// buildListPath skips undefined or empty values so unfiltered lists keep a
// clean URL.
export function buildAdminListPath(path, { page, limit, q, filters } = {}) {
  return buildListPath(path, { page, limit, q, ...filters });
}
