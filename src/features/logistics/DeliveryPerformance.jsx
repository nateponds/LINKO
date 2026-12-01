import { Link } from "react-router-dom";

const rateFormat = new Intl.NumberFormat("en-PH", {
  style: "percent",
  maximumFractionDigits: 1,
});

export default function DeliveryPerformance({ metrics, overdueOnly, onViewOverdue }) {
  const { periodDays, completedDeliveries, completedWithEta, completedOnTime, overdueInFlight } = metrics;
  const onTimeRate = completedWithEta > 0
    ? rateFormat.format(completedOnTime / completedWithEta)
    : "No rate";

  return (
    <section className="logistics-delivery-performance" aria-labelledby="delivery-performance-heading">
      <h2 id="delivery-performance-heading">Delivery performance</h2>
      <p>Deliveries in the last {periodDays} calendar days, including today (Philippine time).</p>
      <dl className="logistics-delivery-metrics">
        <div>
          <dt>Completed deliveries</dt>
          <dd><strong>{completedDeliveries}</strong></dd>
        </div>
        <div>
          <dt>On-time delivery rate</dt>
          <dd>
            <strong>{onTimeRate}</strong>
            <span>{completedOnTime} / {completedWithEta} on time</span>
          </dd>
        </div>
        <div>
          <dt>Overdue in flight</dt>
          <dd>
            <Link
              className="logistics-overdue-link"
              to="/logistics?overdue=true"
              aria-current={overdueOnly ? "true" : undefined}
              onClick={(event) => {
                if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
                  onViewOverdue();
                }
              }}
            >
              <strong>{overdueInFlight}</strong>
              <span>View overdue parcels</span>
            </Link>
          </dd>
        </div>
      </dl>
      <p>
        Completed volume includes deliveries without an ETA. The on-time rate and current overdue count require an ETA.
      </p>
    </section>
  );
}
