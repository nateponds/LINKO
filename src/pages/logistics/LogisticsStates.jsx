import { useEffect } from "react";
import Button from "../../components/ui/Button";

export function LogisticsPlaceholder({ label }) {
  return (
    <div className="logistics-placeholder" role="status" aria-live="polite">
      <span className="logistics-placeholder-bar" />
      <span className="logistics-placeholder-bar logistics-placeholder-bar--short" />
      <span className="logistics-placeholder-label">Loading {label}</span>
    </div>
  );
}

export function LogisticsNotice({ message, onRetry, retryLabel = "Try again", error }) {
  useEffect(() => {
    if (error) console.error(message, error);
  }, [error, message]);
  return (
    <div className="page-empty logistics-notice" role={error ? "alert" : undefined}>
      <p>{message}</p>
      {onRetry ? (
        <Button variant="primary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
