import { ArrowRight, BadgeCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { hueOf, initialOf } from "../../lib/categoryImages";
import "./WholesalerCard.css";

const AVATAR_PALETTE = [
  "var(--color-chart-series-1)",
  "var(--color-chart-series-2)",
  "var(--color-chart-series-3)",
  "var(--color-chart-series-4)",
];

export function WholesalerAvatar({ name, className = "" }) {
  const accent = AVATAR_PALETTE[hueOf(name) % AVATAR_PALETTE.length];
  return (
    <span className={`wholesaler-avatar ${className}`} style={{ "--wholesaler-accent": accent }} aria-hidden="true">
      {initialOf(name)}
    </span>
  );
}

export default function WholesalerCard({ supplier }) {
  const { business_id, business_name, is_verified, product_count } = supplier;
  const place = [supplier.city_municipality ?? supplier.city, supplier.province].filter(Boolean).join(", ");

  return (
    <Link to={`/suppliers/${business_id}`} className="home-wholesaler-card">
      <WholesalerAvatar name={business_name} />
      <span className="home-wholesaler-info">
        <span className="home-wholesaler-name">
          <span className="home-wholesaler-name-text" title={business_name}>{business_name}</span>
          {is_verified && <BadgeCheck size={15} className="verified-badge" aria-label="Verified" />}
        </span>
        {place && <span className="home-wholesaler-meta">{place}</span>}
        <span className="home-wholesaler-meta">
          {product_count} product{product_count === 1 ? "" : "s"}
        </span>
      </span>
      <ArrowRight size={16} className="home-wholesaler-arrow" aria-hidden="true" />
    </Link>
  );
}
