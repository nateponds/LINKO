export function matchesStoreBusiness(activeBusinessId, storeBusinessId) {
  return activeBusinessId != null &&
    storeBusinessId != null &&
    String(activeBusinessId) === String(storeBusinessId);
}
