import { useAuth } from "../../auth/AuthProvider";
import { ROUTE_ACCESS } from "../../auth/roleAccess";
import { matchesStoreBusiness } from "../../lib/storeOwnership";

// A wholesaler browsing the marketplace must never cart their own stock:
// own products get an Inventory link in place of purchase controls.
export function useProductAccess(product) {
  const { activeBusinessId, hasAnyRole } = useAuth();
  const isOwn = matchesStoreBusiness(activeBusinessId, product?.business_id)
    && hasAnyRole(ROUTE_ACCESS["/inventory"]);
  return {
    isOwn,
    canBuy: !isOwn && hasAnyRole(ROUTE_ACCESS["/cart"]),
  };
}
