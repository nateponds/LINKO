import { useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import "./QuantityStepper.css";

function parseQuantity(text) {
  if (!/^\d+$/.test(text.trim())) return null;
  return Number(text.trim());
}

// `− [qty] +` control. The input keeps a local draft so a buyer can clear it
// and type a bulk amount like 25; the value is committed (clamped to
// [min, max]) on blur or Enter. With `onRemove`, stepping below `min` or
// committing 0 removes the line instead of stopping at `min`.
export default function QuantityStepper({
  value,
  max,
  min = 1,
  onChange,
  onRemove,
  itemLabel = "item",
  size = "md",
  disabled = false,
  className = "",
}) {
  const [draft, setDraft] = useState(null);
  const ceiling = Math.max(Math.floor(Number(max)) || 0, min);
  const atMin = value <= min;

  function commit() {
    if (draft === null) return;
    const parsed = parseQuantity(draft);
    setDraft(null);
    if (parsed === null) return;
    if (parsed < min && onRemove) {
      onRemove();
      return;
    }
    const next = Math.min(Math.max(parsed, min), ceiling);
    if (next !== value) onChange(next);
  }

  function decrement() {
    if (atMin) {
      onRemove?.();
      return;
    }
    onChange(value - 1);
  }

  const removing = atMin && Boolean(onRemove);

  return (
    <div
      className={`qty-stepper qty-stepper--${size} ${className}`.trim()}
      role="group"
      aria-label={`Quantity for ${itemLabel}`}
    >
      <button
        type="button"
        className="qty-stepper__btn"
        onClick={decrement}
        disabled={disabled || (atMin && !onRemove)}
        aria-label={removing ? `Remove ${itemLabel}` : `Decrease quantity of ${itemLabel}`}
      >
        {removing ? <Trash2 size={14} aria-hidden="true" /> : <Minus size={14} aria-hidden="true" />}
      </button>
      <input
        className="qty-stepper__input"
        type="text"
        inputMode="numeric"
        aria-label={`Quantity of ${itemLabel}`}
        value={draft ?? String(value)}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value.replace(/[^\d]/g, ""))}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
          if (event.key === "Escape") setDraft(null);
        }}
      />
      <button
        type="button"
        className="qty-stepper__btn"
        onClick={() => onChange(value + 1)}
        disabled={disabled || value >= ceiling}
        aria-label={`Increase quantity of ${itemLabel}`}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
