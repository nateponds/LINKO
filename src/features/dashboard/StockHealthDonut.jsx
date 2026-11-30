import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { buildStockHealth } from "./chartData";
import { sharePercent } from "./dashboardFormat";
import "./dashboardCharts.css";

const STOCK_SLICES = [
  { key: "healthy", name: "Healthy stock", fill: "var(--color-success)" },
  { key: "low", name: "Below 10 in stock", fill: "var(--color-warning)" },
];

function StockTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const slice = payload[0].payload;
  return (
    <div className="dchart-tooltip">
      <span className="dchart-tooltip-label">{slice.name}</span>
      <span className="dchart-tooltip-value">
        <span className={`dchart-swatch tone-${slice.key}`} aria-hidden="true" />
        {slice.value} product{slice.value === 1 ? "" : "s"}
      </span>
    </div>
  );
}

export default function StockHealthDonut({ products, lowStock }) {
  const health = buildStockHealth(products, lowStock);

  if (health.total === 0) {
    return <p className="panel-empty">List products to see stock health here.</p>;
  }

  const slices = STOCK_SLICES.map((slice) => ({
    ...slice,
    value: slice.key === "low" ? health.low : health.healthy,
  })).filter((slice) => slice.value > 0);

  return (
    <div className="dchart dchart-stock">
      <div
        className="dchart-figure"
        role="img"
        aria-label={`${sharePercent(health.healthyShare)} of ${health.total} listed products have healthy stock`}
      >
        <ResponsiveContainer width="100%" height={176}>
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              innerRadius="68%"
              outerRadius="96%"
              paddingAngle={slices.length > 1 ? 2 : 0}
              cornerRadius={4}
              stroke="none"
              isAnimationActive={false}
            >
              {slices.map((slice) => (
                <Cell key={slice.key} fill={slice.fill} />
              ))}
            </Pie>
            <Tooltip content={<StockTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <p className="dchart-center">
          <strong>{sharePercent(health.healthyShare)}</strong>
          <span>healthy</span>
        </p>
      </div>
      <ul className="dchart-legend">
        {STOCK_SLICES.map((slice) => (
          <li key={slice.key}>
            <span className={`dchart-swatch tone-${slice.key}`} aria-hidden="true" />
            <span className="dchart-legend-name">{slice.name}</span>
            <span className="dchart-legend-share">
              {(slice.key === "low" ? health.low : health.healthy).toLocaleString("en-PH")}
            </span>
          </li>
        ))}
      </ul>
      <p className="dchart-legend-foot">{health.total.toLocaleString("en-PH")} products listed</p>
    </div>
  );
}
