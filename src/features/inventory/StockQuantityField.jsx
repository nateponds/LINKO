import { useId } from "react";

export default function StockQuantityField({ label, error, ...inputProps }) {
  const labelId = useId();
  const errorId = `${labelId}-error`;
  return (
    <label>
      <span id={labelId}>{label}</span>
      <input
        type="text"
        inputMode="numeric"
        aria-labelledby={labelId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...inputProps}
      />
      {error && <span className="stock-field-error" id={errorId} role="alert">{error}</span>}
    </label>
  );
}
