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

export function LogisticsNotice({ message, onRetry, retryLabel = "Try again" }) {
  return (
    <div className="page-empty logistics-notice">
      <p>{message}</p>
      {onRetry ? (
        <Button variant="primary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
