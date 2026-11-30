import AlertBanner from "../components/ui/AlertBanner";
import Button from "../components/ui/Button";
import "./SupplierDiscoveryPage.css";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import AppLayout from "../layouts/AppLayout";
import MarketplaceResults from "../features/search/MarketplaceResults";
import MarketplaceSearch from "../features/search/MarketplaceSearch.jsx";
import SupplierGrid from "../features/suppliers/SupplierGrid";
import WholesalerCard from "../features/suppliers/WholesalerCard";
import MarketplaceProductCard from "../features/products/MarketplaceProductCard";
import MarketplaceProductDetails from "../features/products/MarketplaceProductDetails";
import { apiGet } from "../lib/api";
import { imageForCategory } from "../lib/categoryImages";
import { normalizePage } from "../features/suppliers/marketplacePagination";
import { CardGridSkeleton, WholesalerRowSkeleton } from "../components/ui/pageSkeletons";

function SupplierDiscoveryPage() {
  const [searchParams] = useSearchParams();
  const { hash, state } = useLocation();
  const navigate = useNavigate();
  const detailId = searchParams.get("product_id");
  const query = (searchParams.get("q") ?? "").trim();
  const isFiltered = query || searchParams.get("category");

  const [promoAttempt, setPromoAttempt] = useState(0);
  const [promo, setPromo] = useState(null);
  const currentPromo = promo?.attempt === promoAttempt ? promo : null;
  const promoError = currentPromo?.error;
  const promoLoaded = Boolean(currentPromo);

  useEffect(() => {
    if (isFiltered) return undefined;

    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      apiGet("/api/products?limit=10", { signal }),
      apiGet("/api/suppliers?limit=10", { signal }),
    ]).then(([productList, supplierList]) => {
      if (signal.aborted) return;
      setPromo({
        attempt: promoAttempt,
        products: normalizePage(productList).items,
        suppliers: normalizePage(supplierList).items,
      });
    }).catch((error) => {
      if (!signal.aborted && error.name !== "AbortError") {
        setPromo({ attempt: promoAttempt, error: true });
      }
    });
    return () => controller.abort();
  }, [isFiltered, promoAttempt]);

  const products = currentPromo?.products ?? [];
  const suppliers = currentPromo?.suppliers ?? [];
  const featuredProducts = products.slice(0, 5);
  const moreProducts = products.slice(5, 10);
  const topWholesalers = [...suppliers]
    .sort((a, b) => (b.is_verified ? 1 : 0) - (a.is_verified ? 1 : 0))
    .slice(0, 4);

  function openProduct(product) {
    const id = String(product.product_id);
    const next = new URLSearchParams(searchParams);
    next.set("product_id", id);
    navigate({ search: `?${next}`, hash }, { state: { marketplaceDetailId: id } });
  }

  function closeProduct() {
    if (state?.marketplaceDetailId === detailId) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete("product_id");
    navigate({ search: next.toString(), hash }, { replace: true });
  }

  return (
    <AppLayout showSubNav showSearch showCategories SearchComponent={MarketplaceSearch}>
      <div className="discovery-page">
        {!isFiltered && (
          <>
            <section className="market-intro">
              <div className="market-intro__copy">
                <h1>Your next restock<br />starts here.</h1>
                <p>Find wholesale essentials and the people who supply them.</p>
                <a href="#browse-wholesalers" className="market-intro__link">Browse wholesalers <ArrowRight size={17} /></a>
              </div>
              <img src={imageForCategory("Produce", 800)} alt="Fresh produce available from wholesale suppliers" className="market-intro__image" />
            </section>

            {promoError && <AlertBanner variant="error" action={<Button variant="outline" size="sm" onClick={() => setPromoAttempt((previous) => previous + 1)}>Try again</Button>}>Could not load featured products.</AlertBanner>}

            {!promoLoaded ? (
              <section className="home-section">
                <div className="home-section-head">
                  <h2>Featured products</h2>
                </div>
                <CardGridSkeleton count={5} label="Loading featured products" gridClassName="home-product-grid" />
              </section>
            ) : featuredProducts.length > 0 && (
              <section className="home-section">
                <div className="home-section-head">
                  <h2>Featured products</h2>
                  <a href="#browse-wholesalers">Browse wholesalers</a>
                </div>
                <div className="home-product-grid">
                  {featuredProducts.map((product) => (
                    <MarketplaceProductCard product={product} onOpen={openProduct} withCart key={product.product_id} />
                  ))}
                </div>
              </section>
            )}

            {!promoLoaded ? (
              <section className="home-section" id="top-wholesalers">
                <div className="home-section-head">
                  <h2>Wholesalers to know</h2>
                </div>
                <WholesalerRowSkeleton gridClassName="home-wholesaler-row" />
              </section>
            ) : topWholesalers.length > 0 && (
              <section className="home-section" id="top-wholesalers">
                <div className="home-section-head">
                  <h2>Wholesalers to know</h2>
                </div>
                <div className="home-wholesaler-row">
                  {topWholesalers.map((supplier) => (
                    <WholesalerCard supplier={supplier} key={supplier.business_id} />
                  ))}
                </div>
              </section>
            )}

            {!promoLoaded ? (
              <section className="home-section">
                <div className="home-section-head">
                  <h2>More for your business</h2>
                </div>
                <CardGridSkeleton count={5} label="Loading products" gridClassName="home-product-grid" />
              </section>
            ) : moreProducts.length > 0 && (
              <section className="home-section">
                <div className="home-section-head">
                  <h2>More for your business</h2>
                </div>
                <div className="home-product-grid">
                  {moreProducts.map((product) => (
                    <MarketplaceProductCard product={product} onOpen={openProduct} withCart key={product.product_id} />
                  ))}
                </div>
              </section>
            )}

            <div className="home-section-head home-section-head--browse" id="browse-wholesalers">
              <h2>All wholesalers</h2>
            </div>
          </>
        )}
        {query ? (
          <MarketplaceResults
            ProductCardComponent={MarketplaceProductCard}
            SupplierCardComponent={WholesalerCard}
            onOpenProduct={openProduct}
          />
        ) : <SupplierGrid />}
        {detailId && <MarketplaceProductDetails key={detailId} productId={detailId} onClose={closeProduct} />}
      </div>
    </AppLayout>
  );
}

export default SupplierDiscoveryPage;
