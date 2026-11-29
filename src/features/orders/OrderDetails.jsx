import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import { apiGet } from "../../lib/api";
import { peso } from "../../lib/format";
import { buildOrderDetails, formatOrderAddress } from "./orderDetailsModel";
import "./OrderDetails.css";

function useExpandedOrder(orderId) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ key: null, order: null, tiers: [], error: null });
  const key = `${orderId}:${attempt}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const { signal } = controller;

    // Tier metadata is supplementary; a tier lookup failure must not hide items.
    const tiersRequest = apiGet("/api/service-tiers", { signal }).catch((error) => {
      if (error?.name === "AbortError") throw error;
      return [];
    });

    Promise.all([
      apiGet(`/api/orders/${encodeURIComponent(orderId)}`, { signal }),
      tiersRequest,
    ])
      .then(([order, tiers]) => {
        if (active) {
          setState({
            key,
            order,
            tiers: Array.isArray(tiers) ? tiers : [],
            error: null,
          });
        }
      })
      .catch((error) => {
        if (active && error?.name !== "AbortError") {
          setState({ key, order: null, tiers: [], error });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [key, orderId]);

  const current = state.key === key;
  return {
    order: current ? state.order : null,
    tiers: current ? state.tiers : [],
    error: current ? state.error : null,
    loading: !current,
    retry: () => setAttempt((value) => value + 1),
  };
}

function OrderLineItem({ item }) {
  return (
    <li>
      <dl className="order-line-item">
        <div className="order-line-item-product">
          <dt>Product</dt>
          <dd><strong>{item.product_name ?? "-"}</strong></dd>
        </div>
        <div className="order-line-item-sku">
          <dt>SKU</dt>
          <dd>{item.sku ?? "-"}</dd>
        </div>
        <div className="order-line-item-number order-line-item-quantity">
          <dt>Qty</dt>
          <dd>{item.quantity ?? "-"}</dd>
        </div>
        <div className="order-line-item-number order-line-item-unit">
          <dt>Unit price</dt>
          <dd>{peso(item.unit_price_snapshot)}</dd>
        </div>
        <div className="order-line-item-number order-line-item-total">
          <dt>Line total</dt>
          <dd>{peso(item.line_total)}</dd>
        </div>
      </dl>
    </li>
  );
}

export default function OrderDetails({ order, partnerLabel, partnerName }) {
  const resource = useExpandedOrder(order.order_id);
  const summary = buildOrderDetails(order);
  const details = buildOrderDetails(resource.order ?? order, resource.tiers);
  const invoice = order.invoice ?? resource.order?.invoice;
  const itemCount = summary.itemCount;

  return (
    <section
      className="order-expanded-details"
      aria-label={`Details for order ${order.order_id}`}
      aria-busy={resource.loading}
    >
      <dl className="order-details-meta">
        <div><dt>{partnerLabel}</dt><dd>{partnerName ?? "-"}</dd></div>
        <div><dt>Items</dt><dd>{itemCount}</dd></div>
        <div>
          <dt>Invoice</dt>
          <dd>{invoice?.invoice_id ? (
            <Link className="order-invoice-link" to={`/invoices?invoice=${invoice.invoice_id}`}>
              {invoice.invoice_number ?? "View invoice"}
            </Link>
          ) : "-"}</dd>
        </div>
      </dl>

      {resource.loading ? (
        <p className="order-details-status" role="status">Loading order details…</p>
      ) : resource.error ? (
        <AlertBanner
          variant="error"
          action={<Button variant="secondary" onClick={resource.retry}>Try again</Button>}
        >
          Could not load order details: {resource.error.message}
        </AlertBanner>
      ) : (
        <>
          <section className="order-delivery-address" aria-labelledby={`order-address-${order.order_id}`}>
            <h2 id={`order-address-${order.order_id}`}>Delivery address</h2>
            <p>{formatOrderAddress(resource.order?.delivery_address) || "No delivery address is available for this order."}</p>
          </section>

          <section className="order-line-items" aria-labelledby={`order-items-${order.order_id}`}>
            <h2 id={`order-items-${order.order_id}`}>Order items</h2>
            {details.items.length > 0 ? (
              <ul className="order-line-items-list">
                {details.items.map((item) => (
                  <OrderLineItem key={item.order_item_id} item={item} />
                ))}
              </ul>
            ) : (
              <p className="order-details-status">No line items are available for this order.</p>
            )}
          </section>

          <dl className="order-cost-breakdown">
            <div>
              <dt>Merchandise subtotal</dt>
              <dd>{peso(details.merchandiseSubtotal)}</dd>
            </div>
            <div>
              <dt>
                Delivery fee
                <small className="order-delivery-tier">
                  {details.tierName} · {details.deliverySpeed}
                </small>
              </dt>
              <dd>{peso(details.deliveryFee)}</dd>
            </div>
            <div className="order-cost-total">
              <dt><strong>Order total</strong></dt>
              <dd><strong>{peso(details.orderTotal)}</strong></dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}
