// Pure display helpers for the admin product moderation table (issue #93).

// Status is derived from the backend's is_hidden flag (removed_at set), never
// from is_active alone — owner-deleted rows never reach this table.
export function productStatusLabel(product) {
  return product?.is_hidden ? "Hidden" : "Active";
}

// Audit summary for a hidden product: reason, actor, and raw removal
// timestamp. Missing or malformed fields degrade to dashes/null instead of
// throwing so legacy rows (removed_by NULL via migration 029's ON DELETE SET
// NULL) still render. The page formats removedAt with shortDate().
export function takedownMeta(product) {
  if (!product || typeof product !== "object") {
    return { reason: "-", actor: "-", removedAt: null };
  }
  const reason = typeof product.removal_reason === "string" && product.removal_reason.trim() !== ""
    ? product.removal_reason
    : "-";
  const actor = typeof product.removed_by_name === "string" && product.removed_by_name.trim() !== ""
    ? product.removed_by_name
    : "-";
  return { reason, actor, removedAt: product.removed_at ?? null };
}
