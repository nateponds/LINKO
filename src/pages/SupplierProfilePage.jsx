import { useEffect, useEffectEvent } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import AppLayout from "../layouts/AppLayout";
import AlertBanner from "../components/ui/AlertBanner";
import { SupplierProfileSkeleton } from "../components/ui/pageSkeletons";
import MarketplaceSearch from "../features/search/MarketplaceSearch.jsx";
import MarketplaceProductCard from "../features/products/MarketplaceProductCard";
import MarketplaceProductDetails from "../features/products/MarketplaceProductDetails";
import { useProductAccess } from "../features/products/useProductAccess";
import StorefrontHeader from "../features/suppliers/StorefrontHeader";
import StorefrontCategories from "../features/suppliers/StorefrontCategories";
import StorefrontCatalog from "../features/suppliers/StorefrontCatalog";
import {
  STORE_CATEGORY_LIMIT,
  STORE_PRODUCT_LIST,
  clearStorefrontFilters,
  readStorefrontState,
  storefrontProductQuery,
  updateStorefrontParams,
} from "../features/suppliers/storefrontUrl.js";
import { usePaginatedResource } from "../hooks/usePaginatedResource";
import { apiPath, shouldClampPage } from "../lib/marketplacePagination";
import { updateListUrlState } from "../lib/pagination";
import "./SupplierProfilePage.css";

// Catalog-first storefront: products under a compact store header, with every
// filter in the URL. Fetches key on API path strings, so opening the
// ?product_id= overlay never refetches or unmounts the grid.
export default function SupplierProfilePage() {
  const { supplierId } = useParams();
  const { state: locationState } = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const store = readStorefrontState(searchParams);
  const detailId = searchParams.get("product_id");
  const supplierPath = `/api/suppliers/${encodeURIComponent(supplierId)}`;

  const supplierResource = usePaginatedResource(supplierPath);
  const products = usePaginatedResource(apiPath("/api/products", storefrontProductQuery(supplierId, store)));
  const categories = usePaginatedResource(
    apiPath(`${supplierPath}/categories`, { q: store.categoryQuery, limit: STORE_CATEGORY_LIMIT }),
  );
  const supplier = supplierResource.data;
  const { isOwn: isOwnStore } = useProductAccess(supplier);
  const categoryItems = categories.staleData?.items ?? [];
  const categoryName = categoryItems.find((item) => String(item.category_id) === store.categoryId)?.name;

  // A stale ?product_page= past the last page (e.g. after filtering) snaps back.
  const clampTo = shouldClampPage(products.pagination) ? products.pagination.total_pages : 0;
  const clampPage = useEffectEvent((page) => {
    setSearchParams(updateListUrlState(searchParams, { page }, STORE_PRODUCT_LIST), { replace: true });
  });
  useEffect(() => {
    if (clampTo) clampPage(clampTo);
  }, [clampTo]);

  // Overrides the generic route title with the supplier's name.
  useEffect(() => {
    if (supplier?.business_name) document.title = `${supplier.business_name} · LINKO`;
  }, [supplier?.business_name]);

  function update(changes) {
    setSearchParams(updateStorefrontParams(searchParams, changes));
  }

  function setList(changes) {
    setSearchParams(updateListUrlState(searchParams, changes, STORE_PRODUCT_LIST));
  }

  function openProduct(product) {
    const id = String(product.product_id);
    const next = new URLSearchParams(searchParams);
    next.set("product_id", id);
    navigate({ search: `?${next}` }, { state: { marketplaceDetailId: id } });
  }

  function closeProduct() {
    // Opened by a card here or a header-search suggestion elsewhere: one Back
    // returns to where the buyer was.
    const openedHere = locationState?.marketplaceDetailId ?? locationState?.marketplacePreviewId;
    if (openedHere === detailId) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete("product_id");
    setSearchParams(next, { replace: true });
  }

  let body;
  if (supplierResource.error) {
    const missing = supplierResource.error.status === 404;
    body = (
      <AlertBanner variant="error" role="alert">
        {missing ? "This wholesaler could not be found." : `Could not load wholesaler: ${supplierResource.error.message}`}
      </AlertBanner>
    );
  } else if (!supplier) {
    body = <SupplierProfileSkeleton />;
  } else {
    body = (
      <>
        <StorefrontHeader supplier={supplier} isOwnStore={isOwnStore} />
        <div className="storefront-body">
          <StorefrontCategories
            key={store.categoryQuery}
            categories={categoryItems}
            totalProducts={supplier.product_count}
            totalCategories={categories.staleData?.pagination?.total_items ?? 0}
            activeId={store.categoryId}
            onSelect={(id) => update({ category_id: id })}
            query={store.categoryQuery}
            onQuery={(q) => setSearchParams(updateStorefrontParams(searchParams, { category_q: q }), { replace: true })}
          />
          <StorefrontCatalog
            storeName={supplier.business_name}
            state={store}
            categoryName={categoryName}
            resource={products}
            ProductCardComponent={MarketplaceProductCard}
            onOpenProduct={openProduct}
            onChange={update}
            onClearAll={() => setSearchParams(clearStorefrontFilters(searchParams))}
            onPageChange={(page) => setList({ page })}
            onLimitChange={(limit) => setList({ limit })}
          />
        </div>
      </>
    );
  }

  return (
    <AppLayout showSearch SearchComponent={MarketplaceSearch}>
      <div className="supplier-profile-page">
        {body}
        {detailId && (
          <MarketplaceProductDetails
            key={detailId}
            productId={detailId}
            businessId={supplierId}
            showSupplier={false}
            onClose={closeProduct}
          />
        )}
      </div>
    </AppLayout>
  );
}
