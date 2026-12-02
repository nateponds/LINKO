import { BadgeCheck } from "lucide-react";
import { Link } from "react-router-dom";
import Badge from "../../components/ui/Badge";
import "./ProductCard.css";
import { imageForCategory } from "../../lib/categoryImages";
import { stockLimit } from "../../lib/cart";
import { peso, stockBadge } from "../../lib/format";

function defaultStockText(product) {
  const available = stockLimit(product);
  return available > 0 ? `${available} available` : "Out of stock";
}

// Shared product card (storefront + marketplace). The whole card opens the
// product via onOpen; the supplier link and anything passed as children
// (cart controls, own-product notes) do NOT trigger it.
function ProductCard({ product, onOpen, showSupplier = false, stockText, children }) {
  const badge = stockBadge(product.stock_status);
  const city = product.business_city;

  function handleClick(event) {
    if (event.target.closest("a, .product-card__actions")) return;
    onOpen(product);
  }

  return (
    <article className="product-card" onClick={handleClick}>
      <div className="product-card__image">
        <img src={product.image_url ?? imageForCategory(product.category_name)} alt="" loading="lazy" />
        {product.category_name && <span className="product-card__tag">{product.category_name}</span>}
        <Badge variant={badge.variant} className="product-card__stock-badge">{badge.label}</Badge>
      </div>
      <div className="product-card__body">
        {/* The name is the keyboard stop; its click bubbles to the card handler. */}
        <button type="button" className="product-card__name" title={product.product_name}>
          {product.product_name}
        </button>
        {showSupplier && (
          <Link
            to={`/suppliers/${product.business_id}`}
            className="product-card__supplier"
            title={product.business_name}
          >
            <span className="product-card__supplier-name">{product.business_name}</span>
            {product.business_is_verified && (
              <BadgeCheck size={14} className="product-card__verified" aria-label="Verified wholesaler" />
            )}
            {city && <span className="product-card__supplier-city">· {city}</span>}
          </Link>
        )}
        <div className="product-card__meta">
          <span className="product-card__price">{peso(product.unit_price)}</span>
          <span className="product-card__stock">{stockText ?? defaultStockText(product)}</span>
        </div>
        {children && <div className="product-card__actions">{children}</div>}
      </div>
    </article>
  );
}

export default ProductCard;
