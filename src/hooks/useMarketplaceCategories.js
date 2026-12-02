import { useEffect, useState } from "react";
import { apiGet } from "../lib/api";

// The category bar, catalog filters, and header search all need the same
// /api/categories list. One in-flight request is shared per page load so a
// marketplace view never fetches it twice; a failed request is dropped so the
// next mount can retry.
let sharedRequest = null;

function loadCategories() {
  if (!sharedRequest) {
    sharedRequest = apiGet("/api/categories")
      .then((data) => (Array.isArray(data) ? data : []))
      .catch((error) => {
        sharedRequest = null;
        throw error;
      });
  }
  return sharedRequest;
}

export function useMarketplaceCategories() {
  const [state, setState] = useState({ categories: [], loaded: false, failed: false });

  useEffect(() => {
    let active = true;
    loadCategories()
      .then((categories) => {
        if (active) setState({ categories, loaded: true, failed: false });
      })
      .catch(() => {
        if (active) setState({ categories: [], loaded: true, failed: true });
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
