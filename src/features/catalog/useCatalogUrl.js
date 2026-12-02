import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { updateListUrlState } from "../../lib/pagination";
import { clearCatalogFilters, readCatalogState, updateCatalogParams } from "./catalogUrl.js";

export const PRODUCT_LIST = { prefix: "product", defaultLimit: 25 };
export const SUPPLIER_LIST = { prefix: "supplier", defaultLimit: 10 };

export function useCatalogUrl(defaultTab) {
  const [searchParams, setSearchParams] = useSearchParams();
  const state = useMemo(() => readCatalogState(searchParams, { defaultTab }), [defaultTab, searchParams]);

  return {
    searchParams,
    state,
    update: (changes, options) => setSearchParams(updateCatalogParams(searchParams, changes, { defaultTab }), options),
    clearAll: () => setSearchParams(clearCatalogFilters(searchParams)),
    setList: (list, changes, options) => setSearchParams(updateListUrlState(searchParams, changes, list), options),
  };
}
