import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import { useEffect, useEffectEvent, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import PaginationControls from "../../components/ui/PaginationControls";
import { apiGet } from "../../lib/api";
import { readListUrlState, updateListUrlState } from "../../lib/pagination";
import { apiPath, normalizePage, shouldClampPage } from "../../lib/marketplacePagination";
import { normalizeSearchQuery, searchParamsWithoutQuery } from "./marketplaceSearch.js";

function MarketplaceResults({ ProductCardComponent, SupplierCardComponent, onOpenProduct }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = normalizeSearchQuery(searchParams.get("q") ?? "");
  const category = searchParams.get("category") ?? "";
  const productList = readListUrlState(searchParams, { prefix: "product" });
  const supplierList = readListUrlState(searchParams, { prefix: "supplier" });
  const [resolvedCategory, setResolvedCategory] = useState(null);
  const categoryReady = !category || resolvedCategory?.name === category;
  const categoryId = categoryReady ? resolvedCategory?.id : undefined;
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [productPagination, setProductPagination] = useState({ page: productList.page, limit: productList.limit, total_items: 0, total_pages: 0 });
  const [supplierPagination, setSupplierPagination] = useState({ page: supplierList.page, limit: supplierList.limit, total_items: 0, total_pages: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Modal-only URL changes should keep the result cards and their focus targets mounted.
  const clampPage = useEffectEvent((prefix, page) => {
    setSearchParams(updateListUrlState(searchParams, { page }, { prefix }), {
      replace: true,
    });
  });

  useEffect(() => {
    if (!category) return undefined;
    const controller = new AbortController();
    async function loadCategory() {
      try {
        const categories = await apiGet("/api/categories/options", { signal: controller.signal });
        if (controller.signal.aborted) return;
        const match = (Array.isArray(categories) ? categories : []).find((item) => item.category_name === category);
        setResolvedCategory({ name: category, id: match?.category_id });
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") setResolvedCategory({ name: category, id: undefined });
      }
    }
    loadCategory();
    return () => controller.abort();
  }, [category]);

  useEffect(() => {
    if (!categoryReady || !q) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      let clamped = false;
      setLoading(true);
      setError(false);
      try {
        const [productPage, supplierPage] = await Promise.all([
          apiGet(apiPath("/api/products", { q, page: productList.page, limit: productList.limit, category_id: categoryId }), { signal }),
          apiGet(apiPath("/api/suppliers", { q, page: supplierList.page, limit: supplierList.limit, category_id: categoryId }), { signal }),
        ]);
        if (signal.aborted) return;
        const nextProducts = normalizePage(productPage);
        const nextSuppliers = normalizePage(supplierPage);
        if (shouldClampPage(nextProducts.pagination)) {
          clamped = true;
          clampPage("product", nextProducts.pagination.total_pages);
          return;
        }
        if (shouldClampPage(nextSuppliers.pagination)) {
          clamped = true;
          clampPage("supplier", nextSuppliers.pagination.total_pages);
          return;
        }
        setProducts(nextProducts.items);
        setProductPagination(nextProducts.pagination);
        setSuppliers(nextSuppliers.items);
        setSupplierPagination(nextSuppliers.pagination);
      } catch (err) {
        if (!signal.aborted && err.name !== "AbortError") setError(true);
      } finally {
        if (!signal.aborted && !clamped) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [attempt, categoryId, categoryReady, productList.limit, productList.page, q, supplierList.limit, supplierList.page]);

  function changeList(prefix, changes) {
    setSearchParams(updateListUrlState(searchParams, changes, { prefix }));
  }

  function clearSearch() {
    setSearchParams(searchParamsWithoutQuery(searchParams));
  }

  const hasResults = products.length > 0 || suppliers.length > 0;
  const bothEmpty = !loading && !error && !hasResults;
  const scope = category ? <> in <strong>{category}</strong></> : null;

  return (
    <section className="marketplace-results" aria-busy={loading}>
      <div className="marketplace-results__head">
        <div>
          <h2>Search results for “{q}”</h2>
          {category && <p>Filtered by {category}</p>}
        </div>
        <button type="button" className="link-button" onClick={clearSearch}>Clear search</button>
      </div>

      {loading && !hasResults && <p className="grid-empty">Searching products and suppliers…</p>}
      {error && <AlertBanner variant="error" action={<Button variant="outline" size="sm" onClick={() => setAttempt((previous) => previous + 1)}>Try again</Button>}>Could not load search results.</AlertBanner>}
      {bothEmpty && (
        <div className="marketplace-results__empty">
          <Search size={28} aria-hidden="true" />
          <h3>No matches for “{q}”</h3>
          <p>No products or suppliers match this search{scope}.</p>
          <button type="button" className="link-button" onClick={clearSearch}>Clear search</button>
        </div>
      )}

      {!error && hasResults && (
        <>
          <section className="home-section" aria-label="Matching products">
            <div className="home-section-head">
              <h2>Products ({productPagination.total_items})</h2>
            </div>
            {products.length === 0 ? (
              <p className="grid-empty">No products match “{q}”{scope}.</p>
            ) : (
              <div className="home-product-grid">
                {products.map((product) => (
                  <ProductCardComponent product={product} onOpen={onOpenProduct} key={product.product_id} />
                ))}
              </div>
            )}
            <PaginationControls
              pagination={productPagination}
              onPageChange={(page) => changeList("product", { page })}
              onLimitChange={(limit) => changeList("product", { limit })}
              ariaLabel="Product results pagination"
              className="marketplace-results__pagination"
            />
          </section>

          <section className="home-section" aria-label="Matching suppliers">
            <div className="home-section-head">
              <h2>Suppliers ({supplierPagination.total_items})</h2>
            </div>
            {suppliers.length === 0 ? (
              <p className="grid-empty">No suppliers match “{q}”{scope}.</p>
            ) : (
              <div className="home-wholesaler-row">
                {suppliers.map((supplier) => (
                  <SupplierCardComponent supplier={supplier} key={supplier.business_id} />
                ))}
              </div>
            )}
            <PaginationControls
              pagination={supplierPagination}
              onPageChange={(page) => changeList("supplier", { page })}
              onLimitChange={(limit) => changeList("supplier", { limit })}
              ariaLabel="Supplier results pagination"
              className="marketplace-results__pagination"
            />
          </section>
        </>
      )}
    </section>
  );
}

export default MarketplaceResults;
