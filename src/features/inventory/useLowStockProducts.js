import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet } from "../../lib/api";
import { apiPath, normalizePage } from "../../lib/marketplacePagination";

const EMPTY = { items: [], total: 0 };

function compareLowStock(a, b) {
  return a.stock_quantity - b.stock_quantity || a.product_name.localeCompare(b.product_name);
}

function isLowStock(product) {
  return product.stock_status === "low_stock" || product.stock_status === "out_of_stock";
}

export function useLowStockProducts(businessId) {
  const [snapshot, setSnapshot] = useState(null);
  const [revision, setRevision] = useState(0);
  const requestRef = useRef(null);

  useEffect(() => {
    if (!businessId) return;
    const controller = new AbortController();
    requestRef.current = controller;
    // One "attention" request covers the whole restocking cohort (0–10),
    // so the banner reconciles with the dashboard restocking count and its
    // /inventory?stock=attention drilldown.
    apiGet(apiPath("/api/products", { business_id: businessId, stock_status: "attention", limit: 50 }), {
      signal: controller.signal,
    }).then((data) => {
      if (controller.signal.aborted) return;
      const attention = normalizePage(data);
      setSnapshot({
        businessId,
        items: [...attention.items].sort(compareLowStock),
        total: Number(attention.pagination.total_items),
      });
    }).catch(() => {
      // Keep the last loaded alerts if a refresh fails.
    });

    return () => controller.abort();
  }, [businessId, revision]);

  const refresh = useCallback((updatedProduct) => {
    requestRef.current?.abort();
    if (updatedProduct) {
      setSnapshot((current) => {
        if (!current || current.businessId !== updatedProduct.business_id ||
          !current.items.some((item) => item.product_id === updatedProduct.product_id)) {
          return current;
        }
        const items = current.items.filter((item) => item.product_id !== updatedProduct.product_id);
        if (isLowStock(updatedProduct)) items.push(updatedProduct);
        return { ...current, items: items.sort(compareLowStock), total: current.total - (current.items.length - items.length) };
      });
    }
    setRevision((value) => value + 1);
  }, []);

  const { items, total } = snapshot?.businessId === businessId ? snapshot : EMPTY;
  return { items, total, refresh };
}
