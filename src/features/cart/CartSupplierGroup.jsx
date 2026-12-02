import { useId } from "react";
import { Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import AlertBanner from "../../components/ui/AlertBanner";
import Badge from "../../components/ui/Badge";
import QuantityStepper from "../../components/ui/QuantityStepper";
import { useCart } from "../../context/CartProvider";
import { isUnavailable, linesSubtotal, stockLimit } from "../../lib/cart";
import { imageForCategory } from "../../lib/categoryImages";
import { peso } from "../../lib/format";

function CartPageLine({ line, isOwn }) {
  const { updateQuantity, removeProduct } = useCart();
  const { product, productId, quantity, lineTotal } = line;
  const max = stockLimit(product);
  const unavailable = isUnavailable(product);

  return (
    <li className="cart-line">
      <img
        className="cart-line__thumb"
        src={product.image_url ?? imageForCategory(product.category_name, 128)}
        alt=""
        width="64"
        height="64"
      />
      <div className="cart-line__info">
        <Link to={`/suppliers/${product.business_id}?product_id=${productId}`} className="cart-line__name">
          {product.product_name}
        </Link>
        <span className="cart-line__price">{peso(product.unit_price)} / unit</span>
        {unavailable
          ? <Badge variant="danger">Out of stock</Badge>
          : <span className={`cart-line__stock${quantity > max ? " is-over" : ""}`}>Max {max} available</span>}
      </div>
      <div className="cart-line__actions">
        <QuantityStepper
          value={quantity}
          max={max}
          onChange={(next) => updateQuantity(productId, next)}
          itemLabel={product.product_name}
          disabled={unavailable || isOwn}
        />
        <strong className="cart-line__total">{peso(lineTotal)}</strong>
        <button
          type="button"
          className="cart-line__remove"
          aria-label={`Remove ${product.product_name}`}
          onClick={() => removeProduct(productId)}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

// One supplier = one order. Unticking keeps the lines in the cart but leaves
// them out of this checkout.
export default function CartSupplierGroup({ group, included, isOwn, orderLabel, onToggle }) {
  const checkboxId = useId();
  return (
    <section className={`cart-group${included ? "" : " is-excluded"}`} aria-label={group.businessName}>
      <header className="cart-group__head">
        <input
          id={checkboxId}
          type="checkbox"
          className="cart-group__check"
          checked={included}
          disabled={isOwn}
          onChange={(event) => onToggle(group.businessId, event.target.checked)}
        />
        <label htmlFor={checkboxId} className="cart-group__check-label">
          Include {group.businessName} in checkout
        </label>
        <div className="cart-group__title">
          <Link to={`/suppliers/${group.businessId}`}>{group.businessName}</Link>
          {orderLabel && <Badge variant="primary">{orderLabel}</Badge>}
        </div>
        <strong className="cart-group__subtotal">{peso(linesSubtotal(group.lines))}</strong>
      </header>
      {isOwn ? (
        <AlertBanner variant="warning" role="alert" className="cart-group__note">
          These products belong to your active business and are excluded from checkout. Use Remove to clear them from your cart.
        </AlertBanner>
      ) : !included && <p className="cart-group__note">Excluded from this checkout — items stay in your cart.</p>}
      <ul className="cart-group__lines">
        {group.lines.map((line) => <CartPageLine key={line.productId} line={line} isOwn={isOwn} />)}
      </ul>
    </section>
  );
}
