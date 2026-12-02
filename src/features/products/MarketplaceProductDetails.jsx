import { useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { Link } from "react-router-dom";
import ProductDetailModal from "../../components/ui/ProductDetailModal";
import { useCart } from "../../context/CartProvider";
import { apiGet } from "../../lib/api";
import { clampQuantity, stockLimit } from "../../lib/cart";
import { useProductAccess } from "./useProductAccess";

function SupplierCardLink({ product }) {
  const place = [product.business_city, product.business_province].filter(Boolean).join(", ");
  return (
    <Link to={`/suppliers/${product.business_id}`} className="product-modal-supplier">
      <span className="product-modal-supplier__info">
        <span className="product-modal-supplier__name">
          {product.business_name}
          {product.business_is_verified && <BadgeCheck size={15} aria-label="Verified wholesaler" />}
        </span>
        {place && <span className="product-modal-supplier__meta">{place}</span>}
      </span>
      <span className="product-modal-supplier__visit">Visit store →</span>
    </Link>
  );
}

// `businessId` pins the overlay to one store: a storefront must never render
// another supplier's product, even from a hand-edited ?product_id=.
export default function MarketplaceProductDetails({ productId, onClose, showSupplier = true, businessId }) {
  const { cart, addProduct, updateQuantity } = useCart();
  const [result, setResult] = useState(null);
  const [quantityDraft, setQuantityDraft] = useState(null);
  const product = result?.product;
  const { isOwn, canBuy } = useProductAccess(product);
  const maxQuantity = stockLimit(product);
  const inCartQuantity = cart[String(productId)]?.quantity ?? 0;
  const quantity = quantityDraft ?? Math.max(inCartQuantity, 1);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProduct() {
      try {
        const product = await apiGet(`/api/products/${encodeURIComponent(productId)}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (businessId != null && String(product?.business_id) !== String(businessId)) {
          setResult({ error: "This product is not sold by this store." });
          return;
        }
        setResult({ product });
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setResult({ error: error.message });
        }
      }
    }

    loadProduct();
    return () => controller.abort();
  }, [productId, businessId]);

  function changeQuantity(product, value) {
    setQuantityDraft(clampQuantity(value, stockLimit(product)));
  }

  function saveToCart(product) {
    if (inCartQuantity > 0) updateQuantity(product.product_id, quantity, product);
    else addProduct(product, quantity);
    setQuantityDraft(null);
  }

  return (
    <ProductDetailModal
      open
      product={product}
      loading={!result}
      error={result?.error}
      quantity={quantity}
      maxQuantity={maxQuantity}
      inCartQuantity={inCartQuantity}
      onQuantityChange={changeQuantity}
      onAddToCart={canBuy ? saveToCart : undefined}
      onClose={onClose}
      supplierLink={product && showSupplier && <SupplierCardLink product={product} />}
      ownProductAction={isOwn && <Link to="/inventory">Edit in Inventory</Link>}
    />
  );
}
