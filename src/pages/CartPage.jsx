import ListEmptyState from "../components/ui/ListEmptyState";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import AppLayout from "../layouts/AppLayout";
import Button from "../components/ui/Button";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { useAuth } from "../auth/AuthProvider";
import { apiGet, apiSend } from "../lib/api";
import { peso } from "../lib/format";
import { useCart } from "../context/CartProvider";
import CartSupplierGroup from "../features/cart/CartSupplierGroup";
import CheckoutSummary, { CheckoutFeedback } from "../features/cart/CheckoutSummary";
import MarketplaceSearch from "../features/search/MarketplaceSearch.jsx";
import { addressBookCopy, formatAddress } from "../features/settings/addressCopy";
import { checkoutSelection, placeGroupOrders, supplierGroups } from "../lib/cart";
import { matchesStoreBusiness } from "../lib/storeOwnership";
import "./CartPage.css";

export default function CartPage() {
  const { cart, removeProducts } = useCart();
  const { activeBusiness, activeBusinessId, refreshAuth, hasAnyRole } = useAuth();
  const addressCopy = addressBookCopy(activeBusiness);
  const canPickAddress = hasAnyRole(["buyer", "wholesaler"]);
  const [tiers, setTiers] = useState([]);
  const [selectedTierId, setSelectedTierId] = useState(null);
  const [tiersError, setTiersError] = useState(null);
  const [excludedIds, setExcludedIds] = useState([]);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);
  const [pinError, setPinError] = useState(null);
  const [successes, setSuccesses] = useState([]);
  const [failures, setFailures] = useState([]);
  const checkoutFeedbackRef = useRef(null);
  const [confirm, setConfirm] = useState(null);
  const [addressBook, setAddressBook] = useState(null);
  const addressBookReady = canPickAddress && addressBook?.businessId === activeBusinessId;
  const savedAddresses = addressBookReady ? addressBook.addresses : [];
  const selectedAddressId = addressBookReady ? addressBook.selectedId : null;
  const addressesLoading = canPickAddress && !addressBookReady;

  useEffect(() => {
    if (checkoutError || pinError || failures.length || successes.length) {
      checkoutFeedbackRef.current?.scrollIntoView({ block: "center" });
    }
  }, [checkoutError, pinError, failures, successes]);

  useEffect(() => {
    const controller = new AbortController();
    apiGet("/api/service-tiers", { signal: controller.signal })
      .then((tiersList) => {
        const next = Array.isArray(tiersList) ? tiersList : [];
        setTiers(next);
        setSelectedTierId(next[0]?.tier_id ?? null);
      })
      .catch((err) => {
        if (err?.name !== "AbortError") setTiersError(err.message);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!canPickAddress) return undefined;
    const controller = new AbortController();
    const businessId = activeBusinessId;
    apiGet("/api/settings/addresses", { signal: controller.signal })
      .then((data) => {
        const list = Array.isArray(data?.addresses) ? data.addresses : [];
        const preferred = list.find((row) => row.is_default) ?? list[0];
        setAddressBook({ businessId, addresses: list, selectedId: preferred?.address_id ?? null });
      })
      .catch((err) => {
        if (err?.name !== "AbortError") setAddressBook({ businessId, addresses: [], selectedId: null });
      });
    return () => controller.abort();
  }, [activeBusinessId, canPickAddress]);

  const groups = useMemo(() => supplierGroups(cart), [cart]);
  const selectedTier = tiers.find((tier) => tier.tier_id === selectedTierId) ?? null;
  const selection = checkoutSelection(groups, excludedIds, selectedTier, activeBusinessId);
  const selectedCount = selection.selected.length;
  const selectedAddress = savedAddresses.find((row) => row.address_id === selectedAddressId);
  const unpinnedAddress = selectedAddress != null && !selectedAddress.has_coordinates;
  const checkoutDisabled = checkingOut || addressesLoading || selectedCount === 0 || unpinnedAddress;
  const checkoutLabel = checkingOut ? "Placing orders…" : `Place COD orders (${selectedCount})`;

  function toggleSupplier(businessId, included) {
    const id = String(businessId);
    setExcludedIds((current) => (included ? current.filter((item) => item !== id) : [...current, id]));
  }

  function checkoutCart() {
    if (checkoutDisabled) return;
    setCheckoutError(null);
    setPinError(null);

    if (selection.blocker) {
      setCheckoutError(selection.blocker);
      return;
    }
    if (!selectedTierId) {
      setCheckoutError("Please select a delivery tier.");
      return;
    }
    if (canPickAddress && savedAddresses.length === 0) {
      setCheckoutError(`Add a ${addressCopy.noun} in Settings before placing the order.`);
      return;
    }
    if (canPickAddress && !selectedAddress) {
      setCheckoutError(`Choose a ${addressCopy.noun} before placing the order.`);
      return;
    }

    const supplierLabel = selectedCount === 1 ? "1 supplier" : `${selectedCount} suppliers`;
    const names = selection.selected.map((group) => group.businessName).join(", ");
    const addressLine = selectedAddress
      ? ` ${addressCopy.checkoutLabel}: ${selectedAddress.label} (${formatAddress(selectedAddress)}).`
      : "";
    setConfirm({
      title: "Place cash on delivery orders?",
      message: `Place cash on delivery orders with ${supplierLabel} (${names}) for ${selection.itemCount} item${selection.itemCount === 1 ? "" : "s"} totalling ${peso(selection.total)} (including ${peso(selection.deliveryFee)} delivery).${addressLine}`,
      confirmLabel: "Place orders",
      onConfirm: () => { void submitCheckout(selection.selected); },
    });
  }

  async function submitCheckout(groupsToPlace) {
    setCheckingOut(true);
    setCheckoutError(null);
    setPinError(null);
    setSuccesses([]);
    setFailures([]);

    try {
      if (selectedAddress && !selectedAddress.is_default) {
        await apiSend(`/api/settings/addresses/${selectedAddress.address_id}/default`, { method: "POST" });
        await refreshAuth();
        setAddressBook((current) => (current ? {
          ...current,
          addresses: current.addresses.map((row) => ({
            ...row,
            is_default: row.address_id === selectedAddress.address_id,
          })),
        } : current));
      }
    } catch (err) {
      setCheckoutError(err.message);
      setCheckingOut(false);
      return;
    }

    const result = await placeGroupOrders(groupsToPlace, {
      tierId: selectedTierId,
      placeOrder: (body) => apiSend("/api/orders", { body }),
    });
    if (result.placedProductIds.length > 0) removeProducts(result.placedProductIds);
    setPinError(result.pinError);
    setSuccesses(result.placed);
    setFailures(result.failed);
    setCheckingOut(false);
  }

  const address = canPickAddress && groups.length > 0 ? {
    copy: addressCopy,
    loading: addressesLoading,
    addresses: savedAddresses.map((row) => ({ ...row, formatted: formatAddress(row) })),
    selectedId: selectedAddressId,
    onSelect: (nextId) => {
      setAddressBook((current) => (current ? { ...current, selectedId: nextId } : current));
      setCheckoutError(null);
    },
  } : null;
  const feedback = { tiersError, checkoutError, pinError, failures, successes };
  const orderNumbers = new Map(selection.selected.map((group, index) => [group.businessId, index + 1]));

  return (
    <AppLayout showSearch SearchComponent={MarketplaceSearch}>
      <div className="cart-page">
        <header className="cart-page-header">
          <div>
            <h1>Cart</h1>
            {groups.length > 0 && (
              <p>{selection.itemCount} item{selection.itemCount === 1 ? "" : "s"} selected from {selectedCount} of {groups.length} supplier{groups.length === 1 ? "" : "s"}. One order is placed per supplier.</p>
            )}
          </div>
          <ShoppingCart size={22} aria-hidden="true" />
        </header>

        {groups.length === 0 ? (
          <>
            <div className="table-card">
              <ListEmptyState message="Your cart is empty.">
                <Link to="/">Browse marketplace</Link>
              </ListEmptyState>
            </div>
            {(successes.length > 0 || failures.length > 0 || pinError) && (
              <div className="cart-page__feedback" ref={checkoutFeedbackRef}>
                <CheckoutFeedback {...feedback} />
              </div>
            )}
          </>
        ) : (
          <div className="cart-layout">
            <div className="cart-groups">
              {groups.map((group) => {
                const orderNumber = orderNumbers.get(group.businessId);
                const included = orderNumber !== undefined;
                return (
                  <CartSupplierGroup
                    key={group.businessId}
                    group={group}
                    included={included}
                    isOwn={matchesStoreBusiness(activeBusinessId, group.businessId)}
                    orderLabel={included && selectedCount > 1 ? `Order ${orderNumber} of ${selectedCount}` : null}
                    onToggle={toggleSupplier}
                  />
                );
              })}
            </div>
            <CheckoutSummary
              address={address}
              tiers={tiers}
              selectedTierId={selectedTierId}
              onSelectTier={setSelectedTierId}
              selection={selection}
              supplierTotal={groups.length}
              feedback={feedback}
              feedbackRef={checkoutFeedbackRef}
              checkoutLabel={checkoutLabel}
              checkoutDisabled={checkoutDisabled}
              onCheckout={checkoutCart}
            />
          </div>
        )}

        {groups.length > 0 && (
          <div className="cart-checkout-bar">
            <div className="cart-checkout-total">
              <span>Total ({selectedCount} of {groups.length})</span>
              <strong>{peso(selection.total)}</strong>
            </div>
            <Button
              variant="primary"
              size="md"
              disabled={checkoutDisabled}
              onClick={checkoutCart}
            >
              {checkoutLabel}
            </Button>
          </div>
        )}

        <ConfirmDialog
          open={!!confirm}
          title={confirm?.title}
          message={confirm?.message}
          confirmLabel={confirm?.confirmLabel}
          onConfirm={() => { confirm?.onConfirm?.(); setConfirm(null); }}
          onCancel={() => setConfirm(null)}
        />
      </div>
    </AppLayout>
  );
}
