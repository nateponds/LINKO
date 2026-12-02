import "./Catalog.css";
import { useEffect, useEffectEvent, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import Drawer from "../../components/ui/Drawer";
import PaginationControls from "../../components/ui/PaginationControls";
import { CardGridSkeleton, WholesalerRowSkeleton } from "../../components/ui/pageSkeletons";
import { usePaginatedResource } from "../../hooks/usePaginatedResource";
import { apiPath, shouldClampPage } from "../../lib/marketplacePagination";
import { readListUrlState } from "../../lib/pagination";
import CatalogFilters from "./CatalogFilters";
import {
  activeFilterCount,
  catalogChips,
  hasCatalogFilters,
  productQuery,
  sortsForTab,
  supplierQuery,
} from "./catalogUrl.js";
import { PRODUCT_LIST, SUPPLIER_LIST } from "./useCatalogUrl";

const TABS = [
  { value: "products", label: "Products" },
  { value: "wholesalers", label: "Wholesalers" },
];

// Unified Products | Wholesalers explorer. Fetches are keyed on the API path
// strings, so opening the ?product_id= overlay never refetches or unmounts the
// cards it should return focus to.
export default function CatalogExplorer({
  catalog,
  categories,
  categoryId,
  categoryReady,
  ProductCardComponent,
  SupplierCardComponent,
  onOpenProduct,
}) {
  const { searchParams, state, update, clearAll, setList } = catalog;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const productList = readListUrlState(searchParams, PRODUCT_LIST);
  const supplierList = readListUrlState(searchParams, SUPPLIER_LIST);
  const products = usePaginatedResource(
    apiPath("/api/products", productQuery(state, { categoryId, page: productList.page, limit: productList.limit })),
    { enabled: categoryReady },
  );
  const suppliers = usePaginatedResource(
    apiPath("/api/suppliers", supplierQuery(state, { categoryId, page: supplierList.page, limit: supplierList.limit })),
    { enabled: categoryReady },
  );

  const productPagination = products.pagination;
  const supplierPagination = suppliers.pagination;
  // A stale ?page= past the last page (e.g. after filtering) snaps back.
  const productClamp = shouldClampPage(productPagination) ? productPagination.total_pages : 0;
  const supplierClamp = shouldClampPage(supplierPagination) ? supplierPagination.total_pages : 0;
  const clampPage = useEffectEvent((list, page) => setList(list, { page }, { replace: true }));
  useEffect(() => {
    if (productClamp) clampPage(PRODUCT_LIST, productClamp);
    else if (supplierClamp) clampPage(SUPPLIER_LIST, supplierClamp);
  }, [productClamp, supplierClamp]);

  const showingProducts = state.tab === "products";
  const resource = showingProducts ? products : suppliers;
  const shown = resource.staleData;
  const items = shown?.items ?? [];
  const filterCount = activeFilterCount(state);
  const chips = catalogChips(state);
  const filtered = hasCatalogFilters(state);
  const countOf = (data) => (typeof data?.pagination?.total_items === "number" ? ` (${data.pagination.total_items})` : "");

  const filters = <CatalogFilters state={state} categories={categories} onChange={update} />;

  return (
    <section id="catalog" className="catalog" aria-label="Catalog">
      <div className="catalog__toolbar">
        <div className="catalog__tabs" role="group" aria-label="Catalog view">
          {TABS.map((tab) => (
            <button
              type="button"
              key={tab.value}
              className={state.tab === tab.value ? "is-active" : undefined}
              aria-pressed={state.tab === tab.value}
              onClick={() => update({ tab: tab.value })}
            >
              {tab.label}{countOf(tab.value === "products" ? products.staleData : suppliers.staleData)}
            </button>
          ))}
        </div>
        <div className="catalog__toolbar-actions">
          <Button variant="outline" size="sm" className="catalog__filters-button" onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal size={15} aria-hidden="true" />
            Filters{filterCount > 0 && ` (${filterCount})`}
          </Button>
          <label className="catalog__sort">
            <span>Sort</span>
            <select aria-label="Sort results" value={state.sort} onChange={(event) => update({ sort: event.target.value })}>
              {sortsForTab(state.tab).map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="catalog__chips" aria-label="Active filters">
          {chips.map((chip) => (
            <button
              type="button"
              key={chip.key}
              className="catalog__chip"
              aria-label={`Remove ${chip.label} filter`}
              onClick={() => update(chip.clear)}
            >
              {chip.label}
              <X size={13} aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="catalog__clear" onClick={clearAll}>Clear all</button>
        </div>
      )}

      <div className="catalog__layout">
        <aside className="catalog__rail" aria-label="Filters">{filters}</aside>
        <div className="catalog__results" aria-busy={resource.loading}>
          {resource.error && (
            <AlertBanner variant="error" action={<Button variant="outline" size="sm" onClick={resource.reload}>Try again</Button>}>
              Could not load {showingProducts ? "products" : "wholesalers"}.
            </AlertBanner>
          )}
          {!shown && !resource.error && (showingProducts
            ? <CardGridSkeleton count={8} label="Loading products" gridClassName="catalog__grid" />
            : <WholesalerRowSkeleton count={6} label="Loading wholesalers" gridClassName="catalog__wholesalers" />)}
          {shown && items.length === 0 && (
            <div className="catalog__empty">
              <p>
                {showingProducts ? "No products" : "No wholesalers"}
                {filtered ? " match these filters." : " are listed yet."}
              </p>
              {filtered && <Button variant="outline" size="sm" onClick={clearAll}>Clear all filters</Button>}
            </div>
          )}
          {items.length > 0 && (showingProducts ? (
            <div className="catalog__grid">
              {items.map((product) => (
                <ProductCardComponent product={product} onOpen={onOpenProduct} key={product.product_id} />
              ))}
            </div>
          ) : (
            <div className="catalog__wholesalers">
              {items.map((supplier) => (
                <SupplierCardComponent supplier={supplier} key={supplier.business_id} />
              ))}
            </div>
          ))}
          {shown && (
            <PaginationControls
              pagination={shown.pagination}
              disabled={resource.loading}
              onPageChange={(page) => setList(showingProducts ? PRODUCT_LIST : SUPPLIER_LIST, { page })}
              onLimitChange={(limit) => setList(showingProducts ? PRODUCT_LIST : SUPPLIER_LIST, { limit })}
              ariaLabel={`${showingProducts ? "Product" : "Wholesaler"} results pagination`}
              className="catalog__pagination"
            />
          )}
        </div>
      </div>

      <Drawer
        open={filtersOpen}
        title="Filters"
        side="left"
        onClose={() => setFiltersOpen(false)}
        footer={
          <Button className="catalog__drawer-done" onClick={() => setFiltersOpen(false)}>
            Show results{countOf(shown)}
          </Button>
        }
      >
        {filters}
      </Drawer>
    </section>
  );
}
