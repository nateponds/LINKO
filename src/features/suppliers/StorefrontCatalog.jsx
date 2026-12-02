import { useState } from "react";
import { X } from "lucide-react";
import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import PaginationControls from "../../components/ui/PaginationControls";
import SearchField from "../../components/ui/SearchField";
import { CardGridSkeleton } from "../../components/ui/pageSkeletons";
import { PRODUCT_SORTS, STOCK_FILTERS } from "../../lib/productFilters.js";
import { storefrontChips } from "./storefrontUrl.js";

// In-store search keeps its own draft; keyed by the URL query so removing the
// search chip also clears the box.
function StoreSearch({ storeName, query, onSearch }) {
  const [draft, setDraft] = useState(query);
  const label = `Search in ${storeName}`;
  return (
    <SearchField
      compact
      className="storefront-toolbar__search"
      label={label}
      placeholder={label}
      value={draft}
      onChange={setDraft}
      onSubmit={onSearch}
      onClear={() => { setDraft(""); onSearch(""); }}
    />
  );
}

// Products column: toolbar, chips, grid, pagination. The card component is
// injected by the page so this feature stays free of sibling-feature imports.
export default function StorefrontCatalog({
  storeName,
  state,
  categoryName,
  resource,
  ProductCardComponent,
  onOpenProduct,
  onChange,
  onClearAll,
  onPageChange,
  onLimitChange,
}) {
  const shown = resource.staleData;
  const items = shown?.items ?? [];
  const total = shown?.pagination?.total_items;
  const chips = storefrontChips(state, categoryName);

  return (
    <section className="storefront-catalog" aria-label={`${storeName} products`} aria-busy={resource.loading}>
      <div className="storefront-toolbar">
        <StoreSearch key={state.q} storeName={storeName} query={state.q} onSearch={(q) => onChange({ product_q: q })} />
        <label className="storefront-toolbar__select">
          <span>Stock</span>
          <select aria-label="Stock availability" value={state.stockStatus} onChange={(event) => onChange({ stock_status: event.target.value })}>
            {STOCK_FILTERS.map((option) => (
              <option key={option.value || "all"} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="storefront-toolbar__select">
          <span>Sort</span>
          <select
            aria-label="Sort products"
            value={state.sort}
            onChange={(event) => onChange({ sort: event.target.value === "featured" ? null : event.target.value })}
          >
            {PRODUCT_SORTS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="storefront-summary">
        {typeof total === "number" && (
          <p className="storefront-summary__count">
            Showing {items.length} of {total} product{total === 1 ? "" : "s"}
          </p>
        )}
        {chips.length > 0 && (
          <div className="storefront-summary__chips" aria-label="Active filters">
            {chips.map((chip) => (
              <button
                type="button"
                key={chip.key}
                className="storefront-chip"
                aria-label={`Remove ${chip.label} filter`}
                onClick={() => onChange(chip.clear)}
              >
                {chip.label}
                <X size={13} aria-hidden="true" />
              </button>
            ))}
            <button type="button" className="storefront-clear" onClick={onClearAll}>Clear all</button>
          </div>
        )}
      </div>

      {resource.error && (
        <AlertBanner variant="error" action={<Button variant="outline" size="sm" onClick={resource.reload}>Try again</Button>}>
          Could not load products.
        </AlertBanner>
      )}
      {!shown && !resource.error && (
        <CardGridSkeleton count={8} label="Loading products" gridClassName="storefront-grid" />
      )}
      {shown && items.length === 0 && (
        <div className="storefront-empty">
          <p>{chips.length > 0 ? "No products match these filters." : "This store has no products yet."}</p>
          {chips.length > 0 && <Button variant="outline" size="sm" onClick={onClearAll}>Clear all filters</Button>}
        </div>
      )}
      {items.length > 0 && (
        <div className="storefront-grid">
          {items.map((product) => (
            <ProductCardComponent key={product.product_id} product={product} onOpen={onOpenProduct} showSupplier={false} />
          ))}
        </div>
      )}
      {shown && (
        <PaginationControls
          pagination={shown.pagination}
          disabled={resource.loading}
          onPageChange={onPageChange}
          onLimitChange={onLimitChange}
          ariaLabel="Store products pagination"
          className="storefront-pagination"
        />
      )}
    </section>
  );
}
