import "./Catalog.css";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import { CardGridSkeleton, WholesalerRowSkeleton } from "../../components/ui/pageSkeletons";
import { usePaginatedResource } from "../../hooks/usePaginatedResource";

const FEATURED_PRODUCTS_PATH = "/api/products?sort=featured&limit=10";
const VERIFIED_WHOLESALERS_PATH = "/api/suppliers?sort=featured&verified_only=true&limit=10";

// Compact intro + two curated rails, shown on the unfiltered home page only.
export default function HomeRails({ ProductCardComponent, SupplierCardComponent, onOpenProduct, onViewAllProducts }) {
  const products = usePaginatedResource(FEATURED_PRODUCTS_PATH);
  const suppliers = usePaginatedResource(VERIFIED_WHOLESALERS_PATH);
  const featured = products.items.slice(0, 5);
  const verified = suppliers.items.slice(0, 4);

  function retry() {
    if (products.error) products.reload();
    if (suppliers.error) suppliers.reload();
  }

  return (
    <>
      <section className="market-intro">
        <div>
          <h1>Restock from trusted wholesalers</h1>
          <p>Compare prices, check live stock, and order cash on delivery.</p>
        </div>
        <div className="market-intro__links">
          <Button variant="primary" size="sm" onClick={onViewAllProducts}>Browse products</Button>
          <Link to="/suppliers" className="ui-btn ui-btn--outline ui-btn--sm">Browse wholesalers</Link>
        </div>
      </section>

      {(products.error || suppliers.error) && (
        <AlertBanner variant="error" action={<Button variant="outline" size="sm" onClick={retry}>Try again</Button>}>
          Could not load featured listings.
        </AlertBanner>
      )}

      <section className="home-rail" aria-labelledby="featured-products-heading">
        <div className="home-rail__head">
          <h2 id="featured-products-heading">Featured products</h2>
          <button type="button" className="home-rail__more" onClick={onViewAllProducts}>
            View all products <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
        {products.loading ? (
          <CardGridSkeleton count={5} label="Loading featured products" gridClassName="home-rail__products" />
        ) : featured.length > 0 && (
          <div className="home-rail__products">
            {featured.map((product) => (
              <ProductCardComponent product={product} onOpen={onOpenProduct} key={product.product_id} />
            ))}
          </div>
        )}
      </section>

      <section className="home-rail" aria-labelledby="verified-wholesalers-heading">
        <div className="home-rail__head">
          <h2 id="verified-wholesalers-heading">Verified wholesalers</h2>
          <Link to="/suppliers" className="home-rail__more">
            View all wholesalers <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
        {suppliers.loading ? (
          <WholesalerRowSkeleton count={4} gridClassName="home-rail__wholesalers" />
        ) : verified.length > 0 && (
          <div className="home-rail__wholesalers">
            {verified.map((supplier) => (
              <SupplierCardComponent supplier={supplier} key={supplier.business_id} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
