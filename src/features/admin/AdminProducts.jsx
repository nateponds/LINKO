import { useState } from "react";
import AlertBanner from "../../components/ui/AlertBanner";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import ExpandableTableRow from "../../components/ui/ExpandableTableRow";
import Modal from "../../components/ui/Modal";
import PaginationControls from "../../components/ui/PaginationControls";
import SearchField from "../../components/ui/SearchField";
import { TableSkeleton } from "../../components/ui/pageSkeletons";
import { useListUrlState } from "../../hooks/useListUrlState";
import { usePaginatedResource } from "../../hooks/usePaginatedResource";
import {
  useClampListPage,
  useDebouncedListSearch,
  useVisibleRows,
} from "../../hooks/useListControls";
import { apiSend } from "../../lib/api";
import { peso, shortDate } from "../../lib/format";
import { buildAdminListPath } from "./adminPagination";
import { productStatusLabel, takedownMeta } from "./productModeration";

// Read-only product moderation section (issue #93). The table shows active
// products plus administratively hidden ones; the only mutations are the
// existing takedown endpoint (via a reason-bearing modal) and the restore
// endpoint. Editing product copy, price, or stock is intentionally out of
// scope — this is a moderation queue, not a product editor.
export default function AdminProducts() {
  const productsList = useListUrlState({ prefix: "products" });
  const productsSearch = useDebouncedListSearch(productsList);
  const productsResource = usePaginatedResource(buildAdminListPath("/api/admin/products", { ...productsList }));
  const visibleProducts = useVisibleRows(productsResource);
  useClampListPage(productsList, productsResource.pagination);
  const productsPagination = productsResource.pagination ?? { page: productsList.page, limit: productsList.limit, total_items: 0, total_pages: 0 };

  // Hide flow: Modal collects a required reason, then calls the existing
  // takedown endpoint. Restore flow: ConfirmDialog, then the restore endpoint.
  const [hideTarget, setHideTarget] = useState(null);
  const [hideReason, setHideReason] = useState("");
  const [hideError, setHideError] = useState("");
  const [hiding, setHiding] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [mutationError, setMutationError] = useState(null);
  const [confirm, setConfirm] = useState(null);

  function openHideModal(product) {
    setHideTarget(product);
    setHideReason("");
    setHideError("");
  }

  function closeHideModal() {
    setHideTarget(null);
    setHideReason("");
    setHideError("");
  }

  async function submitHide(event) {
    event.preventDefault();
    const reason = hideReason.trim();
    if (!reason) {
      setHideError("A reason is required to take down a product.");
      return;
    }
    setHiding(true);
    try {
      await apiSend(`/api/admin/products/${hideTarget.product_id}/takedown`, {
        method: "POST",
        body: { reason },
      });
      closeHideModal();
      setMutationError(null);
      productsResource.reload();
    } catch (error) {
      // Keep the modal open so the admin can correct or retry the takedown.
      setHideError(error.message);
    } finally {
      setHiding(false);
    }
  }

  async function restoreProduct(product) {
    setRestoringId(product.product_id);
    setMutationError(null);
    try {
      await apiSend(`/api/admin/products/${product.product_id}/restore`, { method: "POST" });
      productsResource.reload();
    } catch (error) {
      setMutationError(error.message);
    } finally {
      setRestoringId(null);
    }
  }

  function requestRestore(product) {
    setConfirm({
      title: "Restore product?",
      message: `Restore ${product.product_name ?? "this product"}? It becomes visible to buyers again with its original listing details.`,
      confirmLabel: "Restore product",
      onConfirm: () => { void restoreProduct(product); },
    });
  }

  return (
    <section className="admin-section">
      <div className="admin-section-head"><h2>Products</h2></div>
      {mutationError && <AlertBanner variant="error">{mutationError}</AlertBanner>}
      {productsResource.error && <AlertBanner variant="error">Could not load products.</AlertBanner>}
      <div className="admin-list-toolbar">
        <SearchField value={productsSearch.value} onChange={productsSearch.setValue} onSubmit={productsSearch.submit} onClear={productsSearch.clear} label="Search products" placeholder="Product or wholesaler" />
      </div>
      <div className="table-card" aria-busy={productsResource.loading}>
        {!productsResource.data && productsResource.loading && visibleProducts.length === 0 ? (
          <TableSkeleton columns={6} rows={6} label="Loading products" />
        ) : visibleProducts.length === 0 ? (
          !productsResource.error && (
            productsList.q ? (
              <div className="page-empty">
                <p>No products match your search.</p>
                <Button variant="outline" size="sm" onClick={productsSearch.clear}>Clear search</Button>
              </div>
            ) : (
              <div className="page-empty"><p>No products yet.</p></div>
            )
          )
        ) : (
          <table className="data-table admin-compact-table">
            <thead><tr><th scope="col">Product</th><th scope="col">Wholesaler</th><th scope="col">Price</th><th scope="col">Stock</th><th scope="col" className="table-status">Status</th><th scope="col">Actions</th></tr></thead>
            <tbody>{visibleProducts.map((product) => {
              const restoring = restoringId === product.product_id;
              return (
                <ExpandableTableRow
                  key={product.product_id}
                  label={product.product_name}
                  cells={[
                    { key: "product", content: <>{product.product_name}<small>{product.sku ?? "No SKU"}</small></> },
                    { key: "wholesaler", content: product.business_name ?? "-" },
                    { key: "price", content: peso(product.unit_price ?? null) },
                    { key: "stock", content: product.stock_quantity ?? "-" },
                    { key: "status", content: <Badge className={`status ${product.is_hidden ? "cancelled" : "notified"}`}>{productStatusLabel(product)}</Badge> },
                    { key: "actions", content: product.is_hidden
                      ? <Button variant="outline" size="sm" disabled={restoring} onClick={() => requestRestore(product)}>{restoring ? "Restoring…" : "Restore"}</Button>
                      : <Button variant="outline" size="sm" onClick={() => openHideModal(product)}>Hide</Button> },
                  ]}
                >
                  {product.is_hidden ? (
                    <dl>
                      <div><dt>Reason</dt><dd>{takedownMeta(product).reason}</dd></div>
                      <div><dt>Taken down</dt><dd>{shortDate(takedownMeta(product).removedAt)}</dd></div>
                      <div><dt>By</dt><dd>{takedownMeta(product).actor}</dd></div>
                    </dl>
                  ) : (
                    <dl>
                      <div><dt>SKU</dt><dd>{product.sku ?? "-"}</dd></div>
                      <div><dt>Image</dt><dd>{product.image_url ?? "-"}</dd></div>
                    </dl>
                  )}
                </ExpandableTableRow>
              );
            })}</tbody>
          </table>
        )}
      </div>
      <PaginationControls pagination={productsPagination} onPageChange={productsList.setPage} onLimitChange={productsList.setLimit} disabled={productsResource.loading} ariaLabel="Products pagination" />

      <Modal open={!!hideTarget} title={hideTarget ? `Hide ${hideTarget.product_name}` : "Hide product"} onClose={closeHideModal} size="sm" className="admin-product-hide-modal">
        {hideError && <p className="form-error" id="hide-product-reason-error" role="alert">{hideError}</p>}
        <form onSubmit={(event) => { void submitHide(event); }}>
          <label>
            Reason *
            <textarea
              value={hideReason}
              onChange={(event) => setHideReason(event.target.value)}
              placeholder="e.g. Prohibited item listed for sale"
              rows={3}
              aria-required="true"
              aria-invalid={hideError ? "true" : undefined}
              aria-describedby={hideError ? "hide-product-reason-error" : undefined}
            />
          </label>
          <p>The product is hidden from buyers immediately. The wholesaler is notified with this reason and can relist it after fixing the issue.</p>
          <div className="modal-actions">
            <Button variant="secondary" type="button" onClick={closeHideModal}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={hiding}>{hiding ? "Hiding…" : "Hide product"}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel}
        onConfirm={() => { confirm?.onConfirm?.(); setConfirm(null); }}
        onCancel={() => setConfirm(null)}
      />
    </section>
  );
}
