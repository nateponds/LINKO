// Buyer-facing product detail modal, opened from the supplier storefront or
// marketplace via ?product_id=. Callers own `open`, the URL, and all cart
// logic; this component only renders and reports intent (prop-driven like
// ConfirmDialog). Browser Back is handled by the caller's router history, so
// closeOnBack stays off here.
// ponytail: no exit animation - a plain fade needs no unmount delay.
import { useEffect, useRef } from "react";
import { ShoppingCart, X } from "lucide-react";
import Badge from "./Badge";
import Button from "./Button";
import QuantityStepper from "./QuantityStepper";
import { imageForCategory } from "../../lib/categoryImages";
import { peso, stockBadge } from "../../lib/format";
import { lockBodyScroll } from "../../lib/bodyScrollLock";
import { ProductModalSkeleton } from "./pageSkeletons";
import { useDialogFocus } from "./useDialogFocus";
import "./ProductDetailModal.css";

const TITLE_ID = "product-detail-title";

export default function ProductDetailModal({
  open,
  product,
  loading = false,
  error = null,
  quantity = 1,
  maxQuantity = 0,
  inCartQuantity = 0,
  onQuantityChange,
  onAddToCart,
  onClose,
  supplierLink,
  ownProductAction,
}) {
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    return lockBodyScroll();
  }, [open]);

  useDialogFocus({
    open,
    dialogRef,
    initialFocusRef: closeButtonRef,
    onEscape: onClose,
  });

  if (!open) return null;

  const badge = product ? stockBadge(product.stock_status) : null;
  const showProduct = !loading && !error && Boolean(product);
  const isAvailable =
    !!product && product.stock_status !== "out_of_stock" && maxQuantity > 0;
  const inCart = inCartQuantity > 0;

  return (
    <div
      className="product-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="product-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={showProduct ? TITLE_ID : undefined}
        aria-label={showProduct ? undefined : "Product details"}
        tabIndex="-1"
        ref={dialogRef}
      >
        <button
          type="button"
          className="product-modal-close"
          aria-label="Close product details"
          ref={closeButtonRef}
          onClick={onClose}
        >
          <X size={18} />
        </button>

        {loading && <ProductModalSkeleton />}
        {!loading && error && (
          <p className="product-modal-status" role="alert">{error}</p>
        )}
        {!loading && !error && !product && (
          <p className="product-modal-status" role="alert">
            That product is not available from this supplier.
          </p>
        )}

        {showProduct && (
          <div className="product-modal-body">
            <div className="product-modal-image">
              <img
                src={product.image_url ?? imageForCategory(product.category_name, 800)}
                alt={product.product_name}
              />
            </div>
            <div className="product-modal-details">
              <div className="product-modal-eyebrow">
                {product.category_name && <Badge variant="primary">{product.category_name}</Badge>}
                {product.sku && <span className="product-modal-sku">SKU {product.sku}</span>}
              </div>
              <h2 id={TITLE_ID} className="product-modal-name">
                {product.product_name}
              </h2>
              {supplierLink}
              <div className="product-modal-price">
                {peso(product.unit_price)}
                <span className="product-modal-unit">per unit</span>
              </div>
              <div className="product-modal-badges">
                <Badge variant={isAvailable ? badge.variant : "danger"}>
                  {isAvailable ? badge.label : "Out of Stock"}
                </Badge>
                {isAvailable && <span className="product-modal-stock">{maxQuantity} available</span>}
              </div>

              {product.description && <p className="product-modal-description">{product.description}</p>}

              {ownProductAction ? (
                <div className="product-modal-own">
                  <strong>This is your product</strong>
                  {ownProductAction}
                </div>
              ) : onAddToCart && (
                <div className="product-modal-actions">
                  <QuantityStepper
                    size="lg"
                    value={isAvailable ? quantity : 1}
                    max={maxQuantity}
                    disabled={!isAvailable}
                    onChange={(value) => onQuantityChange?.(product, value)}
                    itemLabel={product.product_name}
                  />
                  <div className="product-modal-subtotal" aria-live="polite">
                    <span>Subtotal</span>
                    <strong>{isAvailable ? peso(Number(product.unit_price) * quantity) : "-"}</strong>
                  </div>
                  <Button
                    className="product-modal-add"
                    disabled={!isAvailable || (inCart && quantity === inCartQuantity)}
                    aria-label={inCart ? undefined : `Add to cart: ${product.product_name}`}
                    onClick={() => onAddToCart(product)}
                  >
                    <ShoppingCart size={16} aria-hidden="true" />
                    {inCart ? "Update cart" : "Add to cart"}
                  </Button>
                  {inCart && <p className="product-modal-in-cart">In cart: {inCartQuantity}</p>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
