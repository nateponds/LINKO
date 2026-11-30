import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { ROUTE_ACCESS } from "../../auth/roleAccess";
import ProductDetailModal from "../../components/ui/ProductDetailModal";
import { useCart } from "../../context/CartProvider";
import { apiGet } from "../../lib/api";
import { clampQuantity, stockLimit } from "../../lib/cart";

export default function MarketplaceProductDetails({ productId, onClose }) {
  const { hasAnyRole } = useAuth();
  const { addProduct } = useCart();
  const [result, setResult] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const product = result?.product;
  const maxQuantity = stockLimit(product);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProduct() {
      try {
        const product = await apiGet(`/api/products/${encodeURIComponent(productId)}`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResult({ product });
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setResult({ error: error.message });
        }
      }
    }

    loadProduct();
    return () => controller.abort();
  }, [productId]);

  function updateQuantity(product, value) {
    setQuantity(clampQuantity(value, stockLimit(product)));
  }

  function addToCart(product) {
    addProduct(product, quantity);
  }

  return (
    <ProductDetailModal
      open
      product={product}
      loading={!result}
      error={result?.error}
      quantity={quantity}
      maxQuantity={maxQuantity}
      onQuantityChange={updateQuantity}
      onAddToCart={hasAnyRole(ROUTE_ACCESS["/cart"]) ? addToCart : undefined}
      onClose={onClose}
      supplierLink={product && (
        <Link to={`/suppliers/${product.business_id}`}>{product.business_name}</Link>
      )}
    />
  );
}
