import { ShoppingCart } from "lucide-react";
import Button from "../../components/ui/Button";
import QuantityStepper from "../../components/ui/QuantityStepper";
import { useCart } from "../../context/CartProvider";
import { isUnavailable, stockLimit } from "../../lib/cart";

// "Add to cart" that morphs into a live `− [qty] +` stepper once the product is
// in the cart. Stepping below 1 removes the line and restores the button.
export default function ProductCartControl({ product }) {
  const { cart, addProduct, updateQuantity, removeProduct } = useCart();
  const id = String(product.product_id);
  const line = cart[id];

  if (line) {
    return (
      <QuantityStepper
        value={line.quantity}
        max={stockLimit(product)}
        onChange={(quantity) => updateQuantity(id, quantity, product)}
        onRemove={() => removeProduct(id)}
        itemLabel={product.product_name}
      />
    );
  }

  const unavailable = isUnavailable(product);
  return (
    <Button
      className="product-card__add"
      disabled={unavailable}
      aria-label={unavailable ? undefined : `Add to cart: ${product.product_name}`}
      onClick={() => addProduct(product, 1)}
    >
      <ShoppingCart size={15} aria-hidden="true" />
      {unavailable ? "Out of stock" : "Add to cart"}
    </Button>
  );
}
