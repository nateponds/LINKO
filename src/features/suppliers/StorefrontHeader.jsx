import { BadgeCheck, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import Badge from "../../components/ui/Badge";
import { WholesalerAvatar } from "./WholesalerCard";
import { formatSupplierAddress } from "./storefrontUrl.js";

function countLabel(count, one, many) {
  const n = Number(count) || 0;
  return `${n} ${n === 1 ? one : many}`;
}

// Breadcrumbs plus a compact, data-only store header (no marketing copy).
export default function StorefrontHeader({ supplier, isOwnStore }) {
  const name = supplier.business_name ?? "Supplier";
  const address = formatSupplierAddress(supplier);

  return (
    <>
      <nav className="storefront-crumbs" aria-label="Breadcrumb">
        <ol>
          <li><Link to="/">Marketplace</Link></li>
          <li><Link to="/suppliers">Wholesalers</Link></li>
          <li aria-current="page">{name}</li>
        </ol>
      </nav>
      <header className="storefront-header">
        <WholesalerAvatar name={name} className="storefront-header__avatar" />
        <div className="storefront-header__info">
          <div className="storefront-header__title">
            <h1>{name}</h1>
            {supplier.is_verified && (
              <Badge variant="success" className="storefront-header__verified">
                <BadgeCheck size={14} aria-hidden="true" />
                Verified wholesaler
              </Badge>
            )}
            {isOwnStore && <Badge variant="primary">Your store</Badge>}
          </div>
          <div className="storefront-header__stats">
            {address && (
              <p className="storefront-header__address">
                <MapPin size={14} aria-hidden="true" />
                <span>{address}</span>
              </p>
            )}
            <p>{countLabel(supplier.product_count, "product", "products")} · {countLabel(supplier.category_count, "category", "categories")}</p>
          </div>
        </div>
        {isOwnStore && (
          <Link to="/inventory" className="ui-btn ui-btn--primary ui-btn--md storefront-header__manage">
            Manage products
          </Link>
        )}
      </header>
    </>
  );
}
