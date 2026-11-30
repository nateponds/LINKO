import AlertBanner from "../components/ui/AlertBanner";
import Button from "../components/ui/Button";
import { useState, useEffect } from "react";
import { ChevronDown } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import AppLayout from "../layouts/AppLayout";
import { useAuth } from "../auth/AuthProvider";
import { apiGet } from "../lib/api";
import { Skeleton, SkeletonStatus } from "../components/ui/Skeleton";
import RevenueMixPanel from "../features/dashboard/RevenueMixPanel";
import StockHealthDonut from "../features/dashboard/StockHealthDonut";
import TopProductsChart from "../features/dashboard/TopProductsChart";
import { peso } from "../features/dashboard/dashboardFormat";
import "./DashboardPage.css";

const RANGES = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
];

const EMPTY_STATS = {
  revenue: 0,
  orders: 0,
  lowStock: 0,
  products: 0,
  sales: [],
  revenueTrend: [],
  topProducts: [],
  recentActivity: [],
  actionableOrders: { pending: 0, accepted: 0 },
};

// Order lifecycle per migrations 006/013: 'cancelled' and 'returned' are the
// only failure states the orders.status CHECK can produce.
const ALERT_STATUSES = new Set(["cancelled", "returned"]);

function timeAgo(timestamp) {
  const seconds = Math.max(0, (Date.now() - new Date(timestamp).getTime()) / 1000);
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(timestamp).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
  });
}

function activityText(entry) {
  const status = String(entry.status ?? "").toLowerCase();
  const phrasing = {
    pending: "placed by",
    accepted: "accepted for",
    preparing: "being prepared for",
    shipped: "shipped to",
    delivered: "delivered to",
    returned: "returned by",
    cancelled: "cancelled by",
  };
  const verb = phrasing[status] ?? `${status} -`;
  return `Order #${entry.order_id} ${verb} ${entry.buyer_business_name}`;
}

function SalesTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <span className="chart-tooltip-label">{label}</span>
      <span className="chart-tooltip-value">
        <span className="chart-tooltip-swatch" />
        {payload[0].value} order{payload[0].value === 1 ? "" : "s"}
      </span>
      <span className="chart-tooltip-sub">By order placement date</span>
    </div>
  );
}

function RevenueTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <span className="chart-tooltip-label">{label}</span>
      <span className="chart-tooltip-value">
        <span className="chart-tooltip-swatch revenue" />
        {peso(payload[0].value)} net revenue
      </span>
      <span className="chart-tooltip-sub">By invoice issue date · Returned excluded</span>
    </div>
  );
}

const ACTIVITY_PREVIEW_COUNT = 3;

function RecentActivity({ entries }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Recent activity</h2>
      </div>
      {entries.length === 0 ? (
        <p className="panel-empty">Order updates will appear here as they happen.</p>
      ) : (
        <ol className="activity-list" id="dashboard-activity">
          {entries.map((entry, index) => (
            <li
              key={entry.order_id}
              className="activity-item"
              hidden={!expanded && index >= ACTIVITY_PREVIEW_COUNT}
            >
              <span
                aria-hidden="true"
                className={`activity-dot ${ALERT_STATUSES.has(String(entry.status).toLowerCase()) ? "is-alert" : ""}`}
              />
              <div>
                <span className="activity-text">{activityText(entry)}</span>
                <time className="activity-time" dateTime={entry.updated_at}>{timeAgo(entry.updated_at)}</time>
              </div>
            </li>
          ))}
        </ol>
      )}
      {entries.length > ACTIVITY_PREVIEW_COUNT && (
        <button
          type="button"
          className="dashboard-disclosure"
          aria-expanded={expanded}
          aria-controls="dashboard-activity"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show fewer updates" : `Show ${entries.length - ACTIVITY_PREVIEW_COUNT} more updates`}
          <ChevronDown size={16} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { activeBusinessId } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const range = RANGES.find(({ key }) => key === searchParams.get("range"))?.key ?? "30d";
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const requestKey = `${activeBusinessId}:${range}:${attempt}`;
  const current = result?.key === requestKey ? result : null;
  const loading = current === null;
  const stats = current?.stats;
  const overview = snapshot?.businessId === activeBusinessId ? snapshot?.stats : null;

  useEffect(() => {
    const controller = new AbortController();
    apiGet(`/api/dashboard?range=${range}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const nextStats = { ...EMPTY_STATS, ...data };
        setSnapshot({ businessId: activeBusinessId, stats: nextStats });
        setResult({ key: requestKey, stats: nextStats });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key: requestKey, error: true });
      });
    return () => controller.abort();
  }, [activeBusinessId, range, requestKey]);

  return (
    <AppLayout>
      <div className="dashboard-page">
        <header className="dashboard-heading">
          <h1 id="dashboard-performance-title">Dashboard</h1>
            <div className="range-toggle" role="group" aria-label="Sales time range">
              {RANGES.map((item) => (
                <button
                  type="button"
                  key={item.key}
                  aria-pressed={range === item.key}
                  onClick={() => setSearchParams((params) => {
                    const next = new URLSearchParams(params);
                    next.set("range", item.key);
                    return next;
                  }, { replace: true })}
                >
                  {item.label}
                </button>
              ))}
            </div>
        </header>

        <section className="dashboard-performance" aria-labelledby="dashboard-performance-title" aria-busy={loading}>
          {loading && (
            <SkeletonStatus label="Loading dashboard data">
              <Skeleton width="100%" height={62} />
              <div className="dashboard-columns dashboard-loading">
                <Skeleton width="100%" height={220} />
                <Skeleton width="100%" height={220} />
              </div>
            </SkeletonStatus>
          )}
          {current?.error && (
            <AlertBanner variant="error" action={<Button variant="outline" size="sm" onClick={() => setAttempt((previous) => previous + 1)}>Try again</Button>}>
              <strong>{overview ? "Sales data couldn’t load" : "Dashboard couldn’t load"}</strong>
              <p>Try again to refresh your orders and sales.</p>
            </AlertBanner>
          )}

          {stats && (
            <div className="snapshot-grid">
              <dl className="snapshot-metrics">
                <div>
                  <dt>Invoiced revenue<small>By invoice issue date · Returned excluded</small></dt>
                  <dd>{peso(stats.revenue)}</dd>
                </div>
                <div>
                  <dt>Orders placed<small>By order placement date</small></dt>
                  <dd>{stats.orders.toLocaleString("en-PH")}</dd>
                </div>
                <div>
                  <dt>Awaiting a decision<small>Current queue · all time</small></dt>
                  <dd><Link to="/orders?status=Pending">{stats.actionableOrders.pending.toLocaleString("en-PH")}</Link></dd>
                </div>
                <div>
                  <dt>Ready to prepare<small>Current queue · all time</small></dt>
                  <dd><Link to="/orders?status=Accepted">{stats.actionableOrders.accepted.toLocaleString("en-PH")}</Link></dd>
                </div>
              </dl>

              <div className="dashboard-charts">
                <section className="panel snapshot-chart">
                  <div className="panel-head">
                    <div>
                      <h2>Order volume</h2>
                      <span className="panel-sub">By order placement date · {range === "today" ? "Hourly" : "Daily"}</span>
                    </div>
                  </div>
                  {stats.sales.some(({ value }) => value > 0) ? (
                    <div className="chart-wrap">
                      <ResponsiveContainer width="100%" height={310}>
                        <AreaChart data={stats.sales} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                          <defs>
                            <linearGradient id="order-volume-fill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.32} />
                              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0.03} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid vertical={false} stroke="var(--color-chart-grid)" />
                          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-chart-axis)" }} minTickGap={28} dy={6} />
                          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-chart-axis)" }} width={34} />
                          <Tooltip content={<SalesTooltip />} cursor={{ stroke: "var(--color-border)" }} />
                          <Area type="monotone" dataKey="value" stroke="var(--color-primary)" strokeWidth={2.5} fill="url(#order-volume-fill)" activeDot={{ r: 4 }} isAnimationActive={false} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="panel-empty">No orders were placed in this period.</p>
                  )}
                </section>

                <section className="panel snapshot-chart snapshot-revenue">
                  <div className="panel-head">
                    <div>
                      <h2>Revenue trend</h2>
                      <span className="panel-sub">By invoice issue date · {range === "today" ? "Hourly" : "Daily"} · Returned excluded</span>
                    </div>
                    <strong>{peso(stats.revenue)}</strong>
                  </div>
                  {stats.revenueTrend.some((point) => point.value > 0) ? (
                    <div className="chart-wrap">
                      <ResponsiveContainer width="100%" height={310}>
                        <LineChart data={stats.revenueTrend} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                          <CartesianGrid vertical={false} stroke="var(--color-chart-grid)" />
                          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-chart-axis)" }} minTickGap={28} dy={6} />
                          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-chart-axis)" }} width={54} tickFormatter={(value) => `₱${value.toLocaleString("en-PH")}`} />
                          <Tooltip content={<RevenueTooltip />} cursor={{ stroke: "var(--color-border)" }} />
                          <Line type="monotone" dataKey="value" stroke="var(--color-success)" strokeWidth={2.5} strokeLinecap="round" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--color-surface-white)" }} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <p className="panel-empty">No revenue was invoiced in this period.</p>
                  )}
                </section>
              </div>

              <div className="snapshot-bottom">
                <TopProductsChart products={stats.topProducts} />
                <RevenueMixPanel products={stats.topProducts} />
              </div>

              <div className="snapshot-lower">
                <RecentActivity key={activeBusinessId} entries={stats.recentActivity} />
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Inventory health</h2>
                      <span className="panel-sub">Current stock · Below 10 units counts as low</span>
                    </div>
                  </div>
                  <StockHealthDonut products={stats.products} lowStock={stats.lowStock} />
                </section>
              </div>
            </div>
          )}
        </section>


      </div>
    </AppLayout>
  );
}
