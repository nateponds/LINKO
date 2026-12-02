import "./Catalog.css";
// Single horizontal category pill bar (secondary marketplace bar).
export default function CategoryBar({ categories, activeCategory, onSelect }) {
  if (categories.length === 0) return null;

  const pills = [{ category_id: "all", category_name: "All", product_count: null }, ...categories];
  return (
    <nav className="category-bar" aria-label="Product categories">
      <div className="category-bar__inner">
        {pills.map((category) => {
          const name = category.category_id === "all" ? "" : category.category_name;
          const active = name === activeCategory;
          return (
            <button
              type="button"
              key={category.category_id}
              className={`category-bar__pill${active ? " is-active" : ""}`}
              aria-current={active ? "true" : undefined}
              onClick={() => onSelect(name)}
            >
              {category.category_name}
              {typeof category.product_count === "number" && (
                <span className="category-bar__count">{category.product_count}</span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
