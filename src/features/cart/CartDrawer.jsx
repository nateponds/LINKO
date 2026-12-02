import { ArrowRight, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import Drawer from "../../components/ui/Drawer";
import QuantityStepper from "../../components/ui/QuantityStepper";
import { useCart } from "../../context/CartProvider";
import { bundleSubtotal, linesSubtotal, stockLimit, supplierGroups } from "../../lib/cart";
import { imageForCategory } from "../../lib/categoryImages";
import { peso } from "../../lib/format";
import { matchesStoreBusiness } from "../../lib/storeOwnership";
import "./CartDrawer.css";

function CartDrawerLine({ line, onNavigate }) {
  const { updateQuantity, removeProduct } = useCart();
  const { activeBusinessId } = useAuth();
  const { product, productId, quantity, lineTotal } = line;
  const isOwn = matchesStoreBusiness(activeBusinessId, product.business_id);
  return (
    <li className="cart-drawer-line">
      <img
        className="cart-drawer-line__thumb"
        src={product.image_url ?? imageForCategory(product.category_name, 96)}
        alt=""
        width="48"
        height="48"
      />
      <div className="cart-drawer-line__info">
        <Link
          to={`/suppliers/${product.business_id}?product_id=${productId}`}
          className="cart-drawer-line__name"
          onClick={onNavigate}
        >
          {product.product_name}
        </Link>
        <span className="cart-drawer-line__price">{peso(product.unit_price)} each</span>
        <div className="cart-drawer-line__controls">
          {isOwn ? <Badge>Your product</Badge> : (
            <QuantityStepper
              value={quantity}
              max={stockLimit(product)}
              onChange={(next) => updateQuantity(productId, next)}
              itemLabel={product.product_name}
              size="md"
            />
          )}
          <strong className="cart-drawer-line__total">{peso(lineTotal)}</strong>
        </div>
      </div>
      <button
        type="button"
        className="cart-drawer-line__remove"
        aria-label={`Remove ${product.product_name}`}
        onClick={() => removeProduct(productId)}
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

// Slide-over cart opened from the header. Every link inside closes it first,
// because the layout (and this drawer's state) survives store-to-store moves.
export default function CartDrawer({ open, onClose }) {
  const { cart, count } = useCart();
  const navigate = useNavigate();
  const groups = supplierGroups(cart);
  const subtotal = bundleSubtotal(cart);

  function checkout() {
    onClose();
    navigate("/cart");
  }

  const footer = groups.length > 0 && (
    <div className="cart-drawer-footer">
      <div className="cart-drawer-footer__row">
        <span>Items subtotal</span>
        <strong>{peso(subtotal)}</strong>
      </div>
      <p className="cart-drawer-footer__note">
        Delivery fee calculated at checkout (1 order per supplier).
      </p>
      <Button className="cart-drawer-footer__cta" onClick={checkout}>
        Proceed to checkout
        <ArrowRight size={16} aria-hidden="true" />
      </Button>
      <Button variant="outline" className="cart-drawer-footer__cta" onClick={onClose}>
        Continue shopping
      </Button>
    </div>
  );

  return (
    <Drawer
      open={open}
      title={`Your cart (${count} item${count === 1 ? "" : "s"})`}
      onClose={onClose}
      className="cart-drawer"
      footer={footer}
    >
      {groups.length === 0 ? (
        <div className="cart-drawer-empty">
          <p>Your cart is empty.</p>
          <Link to="/" className="ui-btn ui-btn--primary ui-btn--md" onClick={onClose}>
            Browse marketplace
          </Link>
        </div>
      ) : (
        <div className="cart-drawer-groups">
          {groups.map((group) => (
            <section key={group.businessId} className="cart-drawer-group" aria-label={group.businessName}>
              <header className="cart-drawer-group__head">
                <Link to={`/suppliers/${group.businessId}`} onClick={onClose}>{group.businessName}</Link>
                <span>{peso(linesSubtotal(group.lines))}</span>
              </header>
              <ul className="cart-drawer-group__lines">
                {group.lines.map((line) => (
                  <CartDrawerLine key={line.productId} line={line} onNavigate={onClose} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Drawer>
  );
}
