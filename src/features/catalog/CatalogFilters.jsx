import { useId, useState } from "react";
import Button from "../../components/ui/Button";
import { STOCK_FILTERS } from "./catalogUrl.js";

function PriceRange({ minPrice, maxPrice, onApply }) {
  const [draft, setDraft] = useState({ min: minPrice, max: maxPrice });
  const min = draft.min.trim();
  const max = draft.max.trim();
  const invalid = (min !== "" && !/^\d+(\.\d{1,2})?$/.test(min))
    || (max !== "" && !/^\d+(\.\d{1,2})?$/.test(max));
  const reversed = !invalid && min !== "" && max !== "" && Number(min) > Number(max);
  const error = invalid ? "Enter amounts like 150 or 99.50." : reversed ? "Min must not exceed max." : "";
  const unchanged = min === minPrice && max === maxPrice;

  function apply(event) {
    event.preventDefault();
    if (error || unchanged) return;
    onApply({ min_price: min || null, max_price: max || null });
  }

  return (
    <form className="catalog-filters__price" onSubmit={apply} noValidate>
      <div className="catalog-filters__price-inputs">
        <label>
          <span>Min</span>
          <input
            type="text"
            inputMode="decimal"
            value={draft.min}
            placeholder="0"
            aria-invalid={Boolean(error)}
            onChange={(event) => setDraft({ ...draft, min: event.target.value })}
          />
        </label>
        <label>
          <span>Max</span>
          <input
            type="text"
            inputMode="decimal"
            value={draft.max}
            placeholder="Any"
            aria-invalid={Boolean(error)}
            onChange={(event) => setDraft({ ...draft, max: event.target.value })}
          />
        </label>
      </div>
      {error && <p className="catalog-filters__error" role="alert">{error}</p>}
      <Button type="submit" variant="outline" size="sm" disabled={Boolean(error) || unchanged}>
        Apply price
      </Button>
    </form>
  );
}

// Filter rail content, shared by the desktop sidebar and the mobile drawer.
export default function CatalogFilters({ state, categories, onChange }) {
  const id = useId();
  const productsTab = state.tab === "products";

  return (
    <div className="catalog-filters">
      <fieldset className="catalog-filters__group">
        <legend>Category</legend>
        <ul className="catalog-filters__categories">
          {[{ category_id: "all", category_name: "All categories" }, ...categories].map((category) => {
            const name = category.category_id === "all" ? "" : category.category_name;
            const active = name === state.category;
            return (
              <li key={category.category_id}>
                <button
                  type="button"
                  className={active ? "is-active" : undefined}
                  aria-current={active ? "true" : undefined}
                  onClick={() => onChange({ category: name || null })}
                >
                  <span>{category.category_name}</span>
                  {typeof category.product_count === "number" && <span>{category.product_count}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>

      {productsTab && (
        <fieldset className="catalog-filters__group">
          <legend>Availability</legend>
          {STOCK_FILTERS.map((option) => (
            <label className="catalog-filters__choice" key={option.value || "all"}>
              <input
                type="radio"
                name={`${id}-stock`}
                checked={state.stockStatus === option.value}
                onChange={() => onChange({ stock_status: option.value || null })}
              />
              {option.label}
            </label>
          ))}
        </fieldset>
      )}

      {productsTab && (
        <fieldset className="catalog-filters__group">
          <legend>Price range (₱)</legend>
          <PriceRange
            key={`${state.minPrice}|${state.maxPrice}`}
            minPrice={state.minPrice}
            maxPrice={state.maxPrice}
            onApply={onChange}
          />
        </fieldset>
      )}

      <fieldset className="catalog-filters__group">
        <legend>Supplier trust</legend>
        <label className="catalog-filters__choice">
          <input
            type="checkbox"
            checked={state.verifiedOnly}
            onChange={(event) => onChange({ verified_only: event.target.checked ? "true" : null })}
          />
          Verified wholesalers only
        </label>
      </fieldset>
    </div>
  );
}
