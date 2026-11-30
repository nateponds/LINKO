import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { buildTopProductsBars } from "./chartData";
import { peso } from "./dashboardFormat";
import "./dashboardCharts.css";

function BarsTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const bar = payload[0].payload;
  return (
    <div className="dchart-tooltip">
      <span className="dchart-tooltip-label">{bar.fullName}</span>
      {bar.sku && <span className="dchart-tooltip-sub">{bar.sku}</span>}
      <span className="dchart-tooltip-value">
        <span className="dchart-swatch c1" aria-hidden="true" />
        {bar.sold.toLocaleString("en-PH")} unit{bar.sold === 1 ? "" : "s"} · {peso(bar.revenue)}
      </span>
    </div>
  );
}

export default function TopProductsChart({ products }) {
  const bars = buildTopProductsBars(products);

  return (
    <section className="panel dchart dchart-products">
      <div className="panel-head">
        <div>
          <h2>Top products by units sold</h2>
          <span className="panel-sub">
            Accepted, preparing, shipped or delivered orders · Pending, cancelled and returned
            excluded
          </span>
        </div>
      </div>
      {bars.length === 0 ? (
        <p className="panel-empty">No product sales to rank in this period.</p>
      ) : (
        <div
          className="chart-wrap"
          role="img"
          aria-label={`Units sold for the top ${bars.length} products`}
        >
          <ResponsiveContainer width="100%" height="100%" minHeight={264}>
            <BarChart data={bars} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid horizontal={false} stroke="var(--color-chart-grid)" />
              <XAxis
                type="number"
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: "var(--color-chart-axis)" }}
              />
              <YAxis
                type="category"
                dataKey="name"
                width={150}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: "var(--color-chart-axis)" }}
              />
              <Tooltip content={<BarsTooltip />} cursor={{ fill: "var(--color-primary-soft)" }} />
              <Bar
                dataKey="sold"
                fill="var(--color-primary)"
                radius={[0, 4, 4, 0]}
                barSize={18}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
