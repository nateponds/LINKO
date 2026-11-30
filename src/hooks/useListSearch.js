import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useDebouncedValue } from "./useDebouncedValue";

export function useListSearch(list) {
  const { key } = useLocation();
  const [draft, setDraft] = useState(null);
  const debouncedDraft = useDebouncedValue(draft);

  if (draft && draft.key !== key) setDraft(null);

  // Preview results locally so Back can restore the URL from before submit.
  const q = debouncedDraft && draft && debouncedDraft.key === key
    ? debouncedDraft.value.trim()
    : list.q;

  function submit(value, options) {
    const query = value.trim();
    setDraft(null);
    if (query !== list.q || list.page !== 1) list.update({ q: query }, options);
  }

  return {
    value: draft?.key === key ? draft.value : list.q,
    q,
    page: q === list.q ? list.page : 1,
    onChange: (value) => setDraft({ key, value }),
    submit,
  };
}
