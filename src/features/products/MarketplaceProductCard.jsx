import { ShoppingCart } from "lucide-react";
import { useAuth } from "../../auth/AuthProvider";
import { ROUTE_ACCESS } from "../../auth/roleAccess";
import { useCart } from "../../context/CartProvider";
import { isUnavailable } from "../../lib/cart";
import ProductCard from "./ProductCard";

function MarketplaceProductCard({ product, onOpen, withCart: wantsCart = false }) {
  const { hasAnyRole } = useAuth();
  const withCart = wantsCart && hasAnyRole(ROUTE_ACCESS["/cart"]);
  const { addProduct } = useCart();

  function handleAdd() {
    addProduct(product, 1);
  }

  return (
    <ProductCard product={product} showSupplier onOpen={onOpen}>
      <div className="home-product-actions">
        <button type="button" className="home-product-cta" onClick={() => onOpen(product)}>
          View product
        </button>
        {withCart && (
          <button type="button" className="home-product-add" disabled={isUnavailable(product)} onClick={handleAdd}>
            <ShoppingCart size={14} />
            Add
          </button>
        )}
      </div>
      {/* Reserve the final row so product cards stay aligned. */}
      <p className="home-product-note" aria-hidden="true" />
    </ProductCard>
  );
}

export default MarketplaceProductCard;
