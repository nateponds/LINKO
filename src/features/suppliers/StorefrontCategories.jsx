import { useState } from "react";
import SearchField from "../../components/ui/SearchField";

// URL-driven category list: a sticky rail on desktop, a scrollable pill row
// on narrow screens (same markup, CSS decides). A filter box appears only for
// stores with many categories.
export default function StorefrontCategories({
  categories,
  totalProducts,
  totalCategories,
  activeId,
  onSelect,
  query,
  onQuery,
}) {
  const [draft, setDraft] = useState(query);
  const showSearch = totalCategories > 10 || Boolean(query);
  const items = [
    { id: "", name: "All products", count: totalProducts },
    ...categories.map((category) => ({
      id: String(category.category_id),
      name: category.name,
      count: category.product_count,
    })),
  ];

  return (
    <nav className="storefront-categories" aria-label="Store categories">
      <h2 className="storefront-categories__title">Categories</h2>
      {showSearch && (
        <SearchField
          compact
          className="storefront-categories__search"
          label="Filter categories"
          placeholder="Filter categories"
          value={draft}
          onChange={setDraft}
          onSubmit={onQuery}
          onClear={() => { setDraft(""); onQuery(""); }}
        />
      )}
      <ul className="storefront-categories__list">
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id || "all"}>
              <button
                type="button"
                className={active ? "is-active" : undefined}
                aria-current={active ? "true" : undefined}
                onClick={() => onSelect(item.id)}
              >
                <span>{item.name}</span>
                {item.count != null && <span className="storefront-categories__count">{item.count}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
