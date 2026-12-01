import { formatRoleLabel } from "../../auth/roleAccess.js";

// Compact role text for the Users table Role column (issue #85). Global admins
// hold no business memberships (migration 027), so the global role is the whole
// summary; everyone else gets one "Role · Business" entry per membership, in
// the API's stable order, and "-" when the account has none.
export function userRoleSummary(user) {
  if (!user) return "-";
  if (user.global_role) return formatRoleLabel(user.global_role);
  const memberships = Array.isArray(user.memberships) ? user.memberships : [];
  if (memberships.length === 0) return "-";
  return memberships
    .map(
      (membership) =>
        `${formatRoleLabel(membership.role)} · ${membership.business_name ?? "Business"}`,
    )
    .join(", ");
}
