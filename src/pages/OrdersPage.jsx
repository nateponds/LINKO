import Badge from "../components/ui/Badge";
import ListEmptyState from "../components/ui/ListEmptyState";
import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import AppLayout from "../layouts/AppLayout";
import OrderTrackingDialog from "../features/logistics/OrderTrackingDialog";
import SupportModal from "../components/ui/SupportModal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import Button from "../components/ui/Button";
import { apiGet, apiSend } from "../lib/api";
import PaginationControls from "../components/ui/PaginationControls";
import SearchField from "../components/ui/SearchField";
import { useListUrlState } from "../hooks/useListUrlState";
import { useListSearch } from "../hooks/useListSearch";
import { peso, shortDate, statusClass } from "../lib/format";
import { TableSkeleton } from "../components/ui/pageSkeletons";
import ExpandableTableRow from "../components/ui/ExpandableTableRow";
import OrderDetails from "../features/orders/OrderDetails";
import {
  SPEND_PERIOD_OPTIONS,
  spendSummaryNote,
  spendTopWholesaler,
} from "../features/orders/spendSummary";
import "./OrdersPage.css";

// Buyers can watch a parcel from these order states; earlier states have no
// parcel yet, and there is nothing to track once it is fully wound down.
const TRACKABLE_STATUSES = new Set(["shipped", "delivered", "returned"]);

const STATUS_TABS = [
  "All",
  "Pending",
  "Accepted",
  "Preparing",
  "Shipped",
  "Delivered",
  "Returned",
  "Cancelled",
];

const STATUS_LABELS = {
  pending: "Pending",
  accepted: "Accepted",
  preparing: "Preparing",
  shipped: "Shipped",
  delivered: "Delivered",
  returned: "Returned",
  cancelled: "Cancelled",
  canceled: "Cancelled",
};

function normalizeStatus(status) {
  return String(status ?? "")
    .trim()
    .toLowerCase();
}

function statusLabel(status) {
  const normalized = normalizeStatus(status);
  return STATUS_LABELS[normalized] ?? (status || "Unknown");
}

function useOrderPage(path) {
  const [reloadVersion, setReloadVersion] = useState(0);
  const [state, setState] = useState({ data: null, error: null, key: null });
  const key = `${path}:${reloadVersion}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    apiGet(path, { signal: controller.signal })
      .then((data) => active && setState({ data, error: null, key }))
      .catch((error) => {
        if (active && error?.name !== "AbortError") {
          setState((previous) => ({ data: previous.data, error, key }));
        }
      });
    return () => { active = false; controller.abort(); };
  }, [key, path]);

  const current = state.key === key;
  return {
    data: current ? state.data : null,
    staleData: state.data,
    error: current ? state.error : null,
    loading: !current,
    reload: useCallback(() => setReloadVersion((version) => version + 1), []),
  };
}

// Spending summary fetch (issue #92). Unlike the order list there is no useful
// stale display across period or business switches — the numbers would be
// wrong for the new selection — so data clears instead of lingering.
function useSpendSummary(enabled, period, businessId) {
  const [reloadVersion, setReloadVersion] = useState(0);
  const [state, setState] = useState({ data: null, error: null, key: null });
  const key = enabled ? `${businessId}:${period}:${reloadVersion}` : "disabled";

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    const controller = new AbortController();
    apiGet(`/api/orders/summary?period=${period}`, { signal: controller.signal })
      .then((data) => active && setState({ data, error: null, key }))
      .catch((error) => {
        if (active && error?.name !== "AbortError") {
          setState((previous) => ({ data: null, error: error ?? previous.error, key }));
        }
      });
    return () => { active = false; controller.abort(); };
  }, [key, enabled, period]);

  const current = state.key === key;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: !current,
    reload: useCallback(() => setReloadVersion((version) => version + 1), []),
  };
}

export default function OrdersPage() {
  const { activeBusinessId, activeRoles } = useAuth();
  const location = useLocation();
  const list = useListUrlState();
  const search = useListSearch(list);
  const statusFilter = new URLSearchParams(location.search).get("status") || "All";
  const query = new URLSearchParams({ page: String(search.page), limit: String(list.limit) });
  if (search.q) query.set("q", search.q);
  if (statusFilter !== "All") query.set("status", statusFilter.toLowerCase());
  const resource = useOrderPage(`/api/orders?${query.toString()}`);
  const pageData = resource.data ?? resource.staleData;
  const orders = pageData?.items ?? null;
  const pagination = pageData?.pagination ?? null;
  const hasPurchases = orders?.some((order) => activeBusinessId === order.buyer_business_id);
  const hasSales = orders?.some((order) => activeBusinessId !== order.buyer_business_id);
  const partnerColumnLabel = hasPurchases && hasSales ? "Seller / Customer" : hasSales ? "Customer" : "Seller";
  const [updatingId, setUpdatingId] = useState(null);
  const [actionError, setActionError] = useState(null);

  // Buyer spending summary strip (issue #92): shown only when the ACTIVE
  // business holds the buyer role, since the summary is what that business
  // spent as a buyer.
  const isBuyerAccount = activeRoles.includes("buyer");
  const [spendPeriod, setSpendPeriod] = useState("30d");
  const spend = useSpendSummary(isBuyerAccount, spendPeriod, activeBusinessId);

  useEffect(() => {
    const totalPages = resource.data?.pagination?.total_pages ?? 0;
    if (totalPages > 0 && search.page > totalPages) {
      list.update({ page: totalPages }, { replace: true });
    }
  }, [list, resource.data, search.page]);

  // Ship-order modal (wholesaler enters weight at handoff).
  const [shipOrder, setShipOrder] = useState(null);
  const [shipWeight, setShipWeight] = useState("");
  const [shipDimensions, setShipDimensions] = useState("");
  const [shipError, setShipError] = useState(null);

  // Buyer parcel-tracking modal.
  const [trackingOrder, setTrackingOrder] = useState(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);

  async function updateOrderStatus(orderId, nextStatus, extra = {}) {
    setUpdatingId(orderId);
    setActionError(null);

    try {
      await apiSend(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        body: { status: nextStatus, ...extra },
      });
      resource.reload();
    } catch (caughtError) {
      setActionError(caughtError.message);
    } finally {
      setUpdatingId(null);
    }
  }

  // Cancelling/rejecting an order is terminal, so it goes through a confirm
  // dialog. Accept and advance-to-preparing stay one-click.
  function requestStatusChange(order, action) {
    if (action.nextStatus !== "cancelled") {
      void updateOrderStatus(order.order_id, action.nextStatus);
      return;
    }
    const isReject = action.label === "Reject";
    setConfirm({
      title: isReject ? "Reject order?" : "Cancel order?",
      message: isReject
        ? `Reject order #${order.order_id} from ${order.buyer_business_name ?? "this buyer"} for ${peso(order.total)}? This cannot be undone.`
        : `Cancel order #${order.order_id} with ${order.wholesaler_business_name ?? "this seller"} for ${peso(order.total)}? This cannot be undone.`,
      cancelLabel: "Keep order",
      confirmLabel: isReject ? "Reject order" : "Cancel order",
      onConfirm: () => { void updateOrderStatus(order.order_id, action.nextStatus); },
    });
  }

  function closeShipModal() {
    setShipOrder(null);
    setShipError(null);
  }

  async function confirmShip() {
    const weight = Number(shipWeight);
    if (!(weight > 0)) {
      setShipError("Enter a weight in kilograms greater than 0.");
      return;
    }
    const orderId = shipOrder.order_id;
    setShipError(null);
    setShipOrder(null);
    setShipWeight("");
    setShipDimensions("");
    await updateOrderStatus(orderId, "shipped", {
      weight_kg: weight,
      ...(shipDimensions.trim() ? { dimensions: shipDimensions.trim() } : {}),
    });
  }

  function actionsFor(order) {
    const status = normalizeStatus(order.status);
    const actions = [];

    // Buyer parcel tracking is available to whoever can see the order (buyer
    // or wholesaler) once a parcel exists - a read-only modal, no logistics
    // workspace access. Operators still have the full parcel detail page.
    if (order.parcel_id && TRACKABLE_STATUSES.has(status)) {
      actions.push({ label: "Track parcel", onClick: () => setTrackingOrder(order) });
    }

    // Your side of an order is decided by the order, not by your role: the
    // active business is the buyer side if it placed the order (a wholesaler
    // buying stock included) and the seller side if it is the wholesaler.
    const ownsBuyerSide = activeBusinessId === order.buyer_business_id;
    const ownsWholesalerSide = activeBusinessId === order.wholesaler_business_id;

    if (status === "pending") {
      if (ownsWholesalerSide) {
        actions.push({ label: "Accept", nextStatus: "accepted" });
        actions.push({ label: "Reject", nextStatus: "cancelled" });
      } else if (ownsBuyerSide) {
        actions.push({ label: "Cancel", nextStatus: "cancelled" });
      }
      return actions;
    }

    if (!ownsWholesalerSide) {
      return actions;
    }

    if (status === "accepted") {
      actions.push({ label: "Preparing", nextStatus: "preparing" });
    } else if (status === "preparing") {
      // Ship collects the real weight at handoff - open the modal, don't PATCH.
      actions.push({ label: "Ship", onClick: () => setShipOrder(order) });
    }
    // Past "shipped" the courier owns the parcel; delivery is confirmed by
    // their tracking scan, not the wholesaler.

    return actions;
  }

  return (
    <AppLayout>
      <div className="orders-page">
        <div className="page-head">
          <h1>Orders</h1>
          <SearchField
            compact
            value={search.value}
            onChange={search.onChange}
            onSubmit={search.submit}
            onClear={() => search.submit("", { replace: true })}
            label="Search orders"
            clearLabel="Clear search"
            placeholder="Search order no., customer, seller, invoice"
          />
        </div>

        {isBuyerAccount && (
          <section className="orders-summary" aria-label="Spending summary">
            <div className="orders-summary-head">
              <h2>Your spending</h2>
              <label className="orders-summary-period">
                <span>Period</span>
                <select
                  value={spendPeriod}
                  onChange={(event) => setSpendPeriod(event.target.value)}
                >
                  {SPEND_PERIOD_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {spend.error ? (
              <div className="orders-summary-error" role="alert">
                <span>Could not load your spending summary.</span>
                <button type="button" className="clear-list-filters" onClick={spend.reload}>
                  Retry
                </button>
              </div>
            ) : (
              <dl className="orders-summary-cells">
                <div className="orders-summary-cell orders-summary-total">
                  <dt>Total spend</dt>
                  <dd>{spend.loading ? "₱—" : peso(spend.data?.total_spend ?? null)}</dd>
                </div>
                <div className="orders-summary-cell">
                  <dt>Orders</dt>
                  <dd>{spend.loading ? "—" : (spend.data?.order_count ?? 0)}</dd>
                </div>
                <div className="orders-summary-cell">
                  <dt>Top wholesaler</dt>
                  <dd>{spend.loading ? "—" : spendTopWholesaler(spend.data)}</dd>
                </div>
              </dl>
            )}
            <p className="orders-summary-note">{spendSummaryNote(spendPeriod)}</p>
          </section>
        )}

        <div
          className="status-tabs"
          role="group"
          aria-label="Filter by status"
        >
          {STATUS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={normalizeStatus(statusFilter) === normalizeStatus(tab)}
              onClick={() => list.update({ q: search.q, filters: { status: tab === "All" ? "" : tab.toLowerCase() } })}
            >
              {tab}
            </button>
          ))}
        </div>

        <section className="table-card" aria-label="Order results" aria-busy={resource.loading}>
          {actionError && <div className="page-empty page-empty--inline" role="alert">Could not update order: {actionError}</div>}
          <div>
              {orders === null && resource.loading ? (
                <TableSkeleton columns={5} rows={8} label="Loading orders" />
              ) : resource.error && !orders?.length ? (
                <div className="page-empty" role="alert">
                  <strong>Could not load orders.</strong>
                  <button type="button" className="clear-list-filters" onClick={resource.reload}>Try again</button>
                </div>
              ) : (orders?.length ?? 0) === 0 ? (
                <ListEmptyState message={search.q || statusFilter !== "All" ? "No orders match these filters." : "No orders are visible for this account yet."}>
                  {(search.q || statusFilter !== "All") && (
                    <button
                      className="clear-list-filters"
                      type="button"
                      onClick={() => list.update({ q: "", filters: { status: "" } })}
                    >
                      {list.q ? "Clear search" : "Clear filters"}
                    </button>
                  )}
                </ListEmptyState>
              ) : (
                <>
                  {resource.error && (
                    <div className="page-empty page-empty--inline" role="alert">
                      Could not refresh orders. Showing previous results.
                      <button type="button" className="clear-list-filters" onClick={resource.reload}>Try again</button>
                    </div>
                  )}
                  <div className="orders-table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">Order</th>
                          <th scope="col">{partnerColumnLabel}</th>
                          <th scope="col" className="table-status">Status</th>
                          <th scope="col" className="order-number-cell">Total</th>
                          <th scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.map((order) => {
                        const orderActions = actionsFor(order);
                        const disabled = updatingId === order.order_id;
                        const buying = activeBusinessId === order.buyer_business_id;
                        const partner = buying ? order.wholesaler_business_name : order.buyer_business_name;

                        return (
                          <ExpandableTableRow
                            key={order.order_id}
                            label={`Order #${order.order_id}`}
                            cells={[
                              { key: "order", className: "order-identity", content: <>#{order.order_id}<small>{shortDate(order.created_at)}</small></> },
                              { key: "partner", content: partner ?? "-" },
                              { key: "status", content: <Badge className={`status ${statusClass(statusLabel(order.status))}`}>{statusLabel(order.status)}</Badge> },
                              { key: "total", className: "order-number-cell", content: peso(order.total) },
                              {
                                key: "actions",
                                content: orderActions.length > 0 ? (
                                  <div className="order-actions" aria-label={`Actions for order ${order.order_id}`}>
                                    {orderActions.map((action) => (
                                      <button
                                        key={`${action.label}-${action.nextStatus ?? "fn"}`}
                                        className="track-link action-button"
                                        type="button"
                                        disabled={disabled && !action.onClick}
                                        onClick={action.onClick ?? (() => requestStatusChange(order, action))}
                                      >
                                        {disabled && !action.onClick ? "Updating" : action.label}
                                      </button>
                                    ))}
                                  </div>
                                ) : <span className="muted-cell">-</span>,
                              },
                            ]}
                          >
                            <OrderDetails
                              order={order}
                              partnerLabel={buying ? "Seller" : "Customer"}
                              partnerName={partner}
                            />
                          </ExpandableTableRow>
                        );
                      })}
                      </tbody>
                    </table>
                  </div>
                  <PaginationControls
                    pagination={pagination}
                    disabled={resource.loading}
                    onPageChange={(page) => list.update({ q: search.q, page })}
                    onLimitChange={(limit) => list.update({ q: search.q, limit })}
                    ariaLabel="Orders pagination"
                  />
                </>
              )}
          </div>
        </section>

        {/* Ship order: wholesaler records the parcel weight at handoff. */}
        <Modal
          open={!!shipOrder}
          title={shipOrder ? `Ship order #${shipOrder.order_id}` : "Ship order"}
          onClose={closeShipModal}
          size="sm"
          className="ship-order-modal"
        >
          {shipError && <p className="form-error" role="alert">{shipError}</p>}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void confirmShip();
            }}
          >
            <label>
              Weight (kg) *
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={shipWeight}
                onChange={(event) => setShipWeight(event.target.value)}
                placeholder="e.g. 7.5"
                required
              />
            </label>
            <label>
              Dimensions (optional)
              <input
                type="text"
                value={shipDimensions}
                onChange={(event) => setShipDimensions(event.target.value)}
                placeholder="e.g. 40x30x20 cm"
              />
            </label>
            <div className="modal-actions">
              <Button variant="secondary" onClick={closeShipModal}>
                Cancel
              </Button>
              <Button type="submit">
                Ship order
              </Button>
            </div>
          </form>
        </Modal>

        {trackingOrder && (
          <OrderTrackingDialog
            key={trackingOrder.order_id}
            order={trackingOrder}
            onClose={() => setTrackingOrder(null)}
            onSupport={() => setSupportOpen(true)}
          />
        )}

        <SupportModal open={supportOpen} onClose={() => setSupportOpen(false)} />

        <ConfirmDialog
          open={!!confirm}
          title={confirm?.title}
          message={confirm?.message}
          confirmLabel={confirm?.confirmLabel}
          cancelLabel={confirm?.cancelLabel}
          onConfirm={() => { confirm?.onConfirm?.(); setConfirm(null); }}
          onCancel={() => setConfirm(null)}
        />
      </div>
    </AppLayout>
  );
}
