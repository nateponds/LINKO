import { useEffect, useState } from "react";
import { useDebouncedValue } from "./useDebouncedValue";

// Shared list controls for URL-backed admin tables. Extracted verbatim from
// AdminDashboardPage so the products moderation section (issue #93) reuses the
// exact same search, page-clamping, and stale-page behavior.

export function useDebouncedListSearch({ q, setQuery }) {
  const [value, setValue] = useState(q);
  const debouncedValue = useDebouncedValue(value, 300);

  useEffect(() => {
    // URL navigation (reload/back/forward) is the source of truth.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(q);
  }, [q]);

  useEffect(() => {
    if (debouncedValue !== q) setQuery(debouncedValue);
  }, [debouncedValue, q, setQuery]);

  return { value, setValue, submit: () => setQuery(value), clear: () => { setValue(""); setQuery(""); } };
}

export function useClampListPage({ page, setPage }, pagination) {
  useEffect(() => {
    if (!pagination) return;
    const totalPages = pagination.total_pages ?? 0;
    const target = totalPages > 0 ? Math.min(page, totalPages) : 1;
    if (target !== page) setPage(target);
  }, [page, pagination, setPage]);
}

export function useVisibleRows(resource) {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    if (resource.data) {
      // Preserve the last fulfilled page while a new page is requested.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRows(resource.items);
    }
  }, [resource.data, resource.items]);

  return rows;
}
