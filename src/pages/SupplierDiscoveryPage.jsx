import "./SupplierDiscoveryPage.css";
import { useLocation, useNavigate } from "react-router-dom";
import AppLayout from "../layouts/AppLayout";
import MarketplaceSearch from "../features/search/MarketplaceSearch.jsx";
import WholesalerCard from "../features/suppliers/WholesalerCard";
import MarketplaceProductCard from "../features/products/MarketplaceProductCard";
import MarketplaceProductDetails from "../features/products/MarketplaceProductDetails";
import CatalogExplorer from "../features/catalog/CatalogExplorer";
import CategoryBar from "../features/catalog/CategoryBar";
import HomeRails from "../features/catalog/HomeRails";
import { hasCatalogFilters } from "../features/catalog/catalogUrl.js";
import { useCatalogUrl } from "../features/catalog/useCatalogUrl";
import { useMarketplaceCategories } from "../hooks/useMarketplaceCategories";

// `/` is the catalog-first home (intro, curated rails, then the explorer on
// Products); `/suppliers` is the same hub opened on Wholesalers.
function SupplierDiscoveryPage({ defaultTab = "products" }) {
  const { hash, state: locationState } = useLocation();
  const navigate = useNavigate();
  const catalog = useCatalogUrl(defaultTab);
  const { searchParams, state } = catalog;
  const { categories, loaded: categoriesLoaded } = useMarketplaceCategories();
  const detailId = searchParams.get("product_id");
  const categoryId = categories.find((category) => category.category_name === state.category)?.category_id;
  const showHome = defaultTab === "products" && !hasCatalogFilters(state);

  function openProduct(product) {
    const id = String(product.product_id);
    const next = new URLSearchParams(searchParams);
    next.set("product_id", id);
    navigate({ search: `?${next}`, hash }, { state: { marketplaceDetailId: id } });
  }

  function closeProduct() {
    if (locationState?.marketplaceDetailId === detailId) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete("product_id");
    navigate({ search: next.toString(), hash }, { replace: true });
  }

  function viewAllProducts() {
    catalog.update({ tab: "products" });
    document.getElementById("catalog")?.scrollIntoView({ block: "start" });
  }

  return (
    <AppLayout showSearch SearchComponent={MarketplaceSearch}>
      <CategoryBar
        categories={categories}
        activeCategory={state.category}
        onSelect={(name) => catalog.update({ category: name || null, tab: "products" })}
      />
      <div className="discovery-page">
        {showHome && (
          <HomeRails
            ProductCardComponent={MarketplaceProductCard}
            SupplierCardComponent={WholesalerCard}
            onOpenProduct={openProduct}
            onViewAllProducts={viewAllProducts}
          />
        )}
        <CatalogExplorer
          catalog={catalog}
          categories={categories}
          categoryId={categoryId}
          categoryReady={!state.category || categoriesLoaded}
          ProductCardComponent={MarketplaceProductCard}
          SupplierCardComponent={WholesalerCard}
          onOpenProduct={openProduct}
        />
        {detailId && <MarketplaceProductDetails key={detailId} productId={detailId} onClose={closeProduct} />}
      </div>
    </AppLayout>
  );
}

export default SupplierDiscoveryPage;
