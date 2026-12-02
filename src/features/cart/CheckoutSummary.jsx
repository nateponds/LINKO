import { Link } from "react-router-dom";
import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import { isLocationPinError, tierBaseFee } from "../../lib/cart";
import { peso } from "../../lib/format";

function AddressStep({ copy, loading, addresses, selectedId, onSelect }) {
  const selected = addresses.find((row) => row.address_id === selectedId);
  return (
    <div className="checkout-step">
      <label className="checkout-step__title" htmlFor="checkout-address">1. {copy.checkoutLabel}</label>
      {loading && <p className="checkout-step__hint">Loading saved addresses…</p>}
      {!loading && addresses.length === 0 && (
        <p className="checkout-step__hint">
          No saved addresses yet. <Link to="/settings/business-location">Add one in Settings</Link>
        </p>
      )}
      {!loading && addresses.length > 0 && (
        <select id="checkout-address" value={selectedId ?? ""} onChange={(event) => onSelect(Number(event.target.value))}>
          {addresses.map((address) => (
            <option key={address.address_id} value={address.address_id}>
              {address.label}{address.is_default ? " (default)" : ""} – {address.formatted}
            </option>
          ))}
        </select>
      )}
      {selected && !selected.has_coordinates && (
        <AlertBanner
          variant="warning"
          role="alert"
          action={<Link to="/settings/business-location">Pin location</Link>}
        >
          This address has no map pin. Orders can&apos;t be placed until it is pinned.
        </AlertBanner>
      )}
    </div>
  );
}

function SpeedStep({ tiers, selectedId, supplierCount, onSelect }) {
  return (
    <fieldset className="checkout-step checkout-speed">
      <legend className="checkout-step__title">2. Delivery speed</legend>
      {tiers.map((tier) => {
        const days = Number(tier.estimated_days);
        return (
          <label key={tier.tier_id} className={`checkout-speed__card${tier.tier_id === selectedId ? " is-selected" : ""}`}>
            <input
              type="radio"
              name="delivery-speed"
              value={tier.tier_id}
              checked={tier.tier_id === selectedId}
              onChange={() => onSelect(tier.tier_id)}
            />
            <span className="checkout-speed__name">{tier.tier_name}</span>
            <span className="checkout-speed__eta">{days} {days === 1 ? "day" : "days"}</span>
            <span className="checkout-speed__fee">
              {peso(tierBaseFee(tier))} / supplier order
              {supplierCount > 1 && ` × ${supplierCount}`}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function CheckoutFeedback({ tiersError, checkoutError, pinError, failures, successes }) {
  const otherFailures = failures.filter((failure) => !isLocationPinError(failure));
  return (
    <>
      {tiersError && <AlertBanner variant="error">Could not load delivery tiers: {tiersError}</AlertBanner>}
      {checkoutError && <AlertBanner variant="error">{checkoutError}</AlertBanner>}
      {pinError && (
        <AlertBanner variant="error" action={<Link to="/settings/business-location">Go to Settings</Link>}>
          {pinError}
        </AlertBanner>
      )}
      {otherFailures.length > 0 && (
        <AlertBanner variant="error">
          {otherFailures.map((failure) => (
            <p key={failure.businessId}>{failure.businessName}: {failure.message}</p>
          ))}
        </AlertBanner>
      )}
      {successes.length > 0 && (
        <AlertBanner variant="success" action={<Link to="/orders">View orders</Link>}>
          <p><strong>Cash on delivery orders placed</strong></p>
          {successes.map((order) => (
            <p key={order.businessId}>
              {order.businessName}: order #{order.orderId}
              {order.status ? ` · ${order.status}` : ""}
              {order.total != null ? ` · ${peso(order.total)}` : ""}
            </p>
          ))}
        </AlertBanner>
      )}
    </>
  );
}

// Sticky right column of /cart: address, speed, totals for ticked suppliers.
export default function CheckoutSummary({
  address,
  tiers,
  selectedTierId,
  onSelectTier,
  selection,
  supplierTotal,
  feedback,
  feedbackRef,
  checkoutLabel,
  checkoutDisabled,
  onCheckout,
}) {
  const count = selection.selected.length;
  return (
    <aside className="checkout-summary" aria-label="Checkout summary">
      <h2>Checkout</h2>
      {address && <AddressStep {...address} />}
      {tiers.length > 0 && (
        <SpeedStep tiers={tiers} selectedId={selectedTierId} supplierCount={count} onSelect={onSelectTier} />
      )}
      <div className="checkout-step checkout-totals">
        <h3 className="checkout-step__title">3. Order summary</h3>
        <p className="checkout-totals__suppliers">{count} of {supplierTotal} supplier{supplierTotal === 1 ? "" : "s"} selected</p>
        <dl>
          <div><dt>Items ({selection.itemCount})</dt><dd>{peso(selection.subtotal)}</dd></div>
          <div><dt>Delivery ({count} order{count === 1 ? "" : "s"})</dt><dd>{peso(selection.deliveryFee)}</dd></div>
          <div className="checkout-totals__grand"><dt>Total (Cash on Delivery)</dt><dd>{peso(selection.total)}</dd></div>
        </dl>
      </div>
      <div className="checkout-summary__feedback" ref={feedbackRef}>
        <CheckoutFeedback {...feedback} />
      </div>
      <Button className="checkout-summary__cta" disabled={checkoutDisabled} onClick={onCheckout}>
        {checkoutLabel}
      </Button>
    </aside>
  );
}
