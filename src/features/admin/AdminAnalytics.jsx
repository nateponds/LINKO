import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AlertBanner from "../../components/ui/AlertBanner";
import Button from "../../components/ui/Button";
import { apiGet } from "../../lib/api";
import { peso } from "../../lib/format";
import {
  ANALYTICS_PERIODS,
  buildBusinessDrilldowns,
  buildTrendPoints,
  DEFAULT_PERIOD,
  normalizeAnalytics,
} from "./adminAnalytics";
import "./adminAnalytics.css";

function AnalyticsTooltip({ active, payload }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="admin-analytics-tooltip">
      <p className="admin-analytics-tooltip-label">{point.date}</p>
      <p className="admin-analytics-tooltip-value">
        {point.orders} {point.orders === 1 ? "order" : "orders"} placed
      </p>
      <p className="admin-analytics-tooltip-sub">{peso(point.value)} gross placed-order value</p>
    </div>
  );
}

// Platform-wide analytics panel (issue #78). Replaces the operations overview
// with period-scoped aggregates: business KPIs drill into the /admin
// businesses list, order KPIs stay static (no confidentiality-safe admin
// order list), and a Recharts trend shows daily order volume.
export default function AdminAnalytics() {
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [reloadTick, setReloadTick] = useState(0);
  const [state, setState] = useState({ key: DEFAULT_PERIOD, data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    const key = period;
    apiGet(`/api/admin/analytics?period=${encodeURIComponent(period)}`, { signal: controller.signal })
      .then((data) => setState({ key, data: normalizeAnalytics(data), error: null }))
      .catch((error) => {
        if (error?.name !== "AbortError") {
          setState((previous) => ({
            key,
            data: previous.key === key ? previous.data : null,
            error,
          }));
        }
      });
    return () => controller.abort();
  }, [period, reloadTick]);

  // A period change starts a new request; the previous period's data is held
  // back until its own response arrives, so KPIs and chart never mix periods
  // and a slow stale response can never replace newer data. In-flight
  // requests are aborted on cleanup as a second guard.
  const current = state.key === period ? state : { data: null, error: null };
  const loading = !current.data && !current.error;
  const analytics = current.data;
  const trendPoints = buildTrendPoints(analytics?.orders.trend);
  const drilldowns = analytics ? buildBusinessDrilldowns(analytics, "/admin") : [];

  function retry() {
    setReloadTick((tick) => tick + 1);
  }

  return (
    <section className="admin-analytics" aria-label="Platform analytics" aria-busy={loading}>
      <div className="admin-analytics-head">
        <div>
          <h2>Platform analytics</h2>
          <p className="admin-analytics-window">
            {analytics
              ? `Business calendar: ${analytics.window.from} to ${analytics.window.to}`
              : "Business calendar"}
          </p>
        </div>
        <div className="admin-analytics-periods" role="group" aria-label="Analytics period">
          {ANALYTICS_PERIODS.map((option) => (
            <button
              key={option.value}
              type="button"
              className={
                period === option.value
                  ? "admin-analytics-period is-active"
                  : "admin-analytics-period"
              }
              aria-pressed={period === option.value}
              onClick={() => setPeriod(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {current.error ? (
        <AlertBanner
          variant="error"
          action={<Button variant="outline" size="sm" onClick={retry}>Try again</Button>}
        >
          Could not load analytics: {current.error.message}
        </AlertBanner>
      ) : loading ? (
        <p className="admin-analytics-loading">Loading analytics…</p>
      ) : (
        <>
          <div className="admin-analytics-grid">
            <div className="admin-analytics-kpis">
              <h3>Businesses (all time)</h3>
              <ul className="admin-analytics-tiles">
                {drilldowns.map((drilldown) => (
                  <li key={drilldown.key}>
                    <Link className="admin-analytics-tile" to={drilldown.href}>
                      <span className="admin-analytics-tile-value">{drilldown.value}</span>
                      <span className="admin-analytics-tile-label">{drilldown.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="admin-analytics-kpis">
              <h3>Orders (period)</h3>
              <ul className="admin-analytics-tiles">
                <li className="admin-analytics-static">
                  <div className="admin-analytics-tile">
                    <span className="admin-analytics-tile-value">{analytics.orders.total}</span>
                    <span className="admin-analytics-tile-label">Orders placed</span>
                  </div>
                </li>
                <li className="admin-analytics-static">
                  <div className="admin-analytics-tile">
                    <span className="admin-analytics-tile-value">
                      {peso(analytics.orders.grossPlacedOrderValue)}
                    </span>
                    <span className="admin-analytics-tile-label">Gross placed-order value</span>
                  </div>
                </li>
                {Object.entries(analytics.orders.byStatus).map(([status, count]) => (
                  <li key={status} className="admin-analytics-static">
                    <div className="admin-analytics-tile">
                      <span className="admin-analytics-tile-value">{count}</span>
                      <span className="admin-analytics-tile-label">{status}</span>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="admin-analytics-note">
                Order figures are aggregates only; order records stay confidential between
                buyers and sellers.
              </p>
            </div>
          </div>
          <div
            className="admin-analytics-chart"
            role="img"
            aria-label={`Orders placed per day from ${analytics.window.from} to ${analytics.window.to}`}
          >
            <ResponsiveContainer width="100%" height="100%" minHeight={240}>
              <BarChart
                data={trendPoints}
                margin={{ top: 8, right: 8, bottom: 0, left: -16 }}
              >
                <CartesianGrid stroke="var(--color-chart-grid)" vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke="var(--color-chart-axis)"
                  minTickGap={28}
                  tickLine={false}
                  axisLine={{ stroke: "var(--color-chart-grid)" }}
                />
                <YAxis
                  stroke="var(--color-chart-axis)"
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<AnalyticsTooltip />} isAnimationActive={false} />
                <Bar
                  dataKey="orders"
                  name="Orders"
                  fill="var(--color-chart-series-1)"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
}
