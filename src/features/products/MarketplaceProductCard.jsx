import { Link } from "react-router-dom";
import Badge from "../../components/ui/Badge";
import ProductCard from "./ProductCard";
import ProductCartControl from "./ProductCartControl";
import { useProductAccess } from "./useProductAccess";

function MarketplaceProductCard({ product, onOpen, showSupplier = true }) {
  const { isOwn, canBuy } = useProductAccess(product);

  let actions = null;
  if (isOwn) {
    actions = (
      <div className="product-card__own">
        <Badge>Your product</Badge>
        <Link to="/inventory">Manage</Link>
      </div>
    );
  } else if (canBuy) {
    actions = <ProductCartControl product={product} />;
  }

  return (
    <ProductCard product={product} showSupplier={showSupplier} onOpen={onOpen}>
      {actions}
    </ProductCard>
  );
}

export default MarketplaceProductCard;
