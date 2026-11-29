import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { buildRevenueMix } from "./chartData";
import { compactPeso, peso, sharePercent } from "./dashboardFormat";
import "./dashboardCharts.css";

function MixTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const slice = payload[0].payload;
  return (
    <div className="dchart-tooltip">
      <span className="dchart-tooltip-label">{slice.name}</span>
      <span className="dchart-tooltip-value">
        <span className={`dchart-swatch ${slice.tone}`} aria-hidden="true" />
        {peso(slice.value)} · {sharePercent(slice.share)}
      </span>
    </div>
  );
}

export default function RevenueMixPanel({ products }) {
  const { total, slices } = buildRevenueMix(products);

  return (
    <section className="panel dchart">
      <div className="panel-head">
        <div>
          <h3>Revenue mix</h3>
          <span className="panel-sub">Share of order value across top products</span>
        </div>
      </div>
      {slices.length === 0 ? (
        <p className="panel-empty">No product revenue to break down in this period.</p>
      ) : (
        <>
          <div
            className="dchart-figure"
            role="img"
            aria-label={`Revenue mix of ${slices.length} top products, totalling ${peso(total)}`}
          >
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="62%"
                  outerRadius="92%"
                  paddingAngle={slices.length > 1 ? 2 : 0}
                  cornerRadius={4}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {slices.map((slice) => (
                    <Cell key={`${slice.tone}:${slice.name}`} fill={slice.fill} />
                  ))}
                </Pie>
                <Tooltip content={<MixTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <p className="dchart-center">
              <strong>{compactPeso(total)}</strong>
              <span>invoiced</span>
            </p>
          </div>
          <ul className="dchart-legend">
            {slices.map((slice) => (
              <li key={`${slice.tone}:${slice.name}`}>
                <span className={`dchart-swatch ${slice.tone}`} aria-hidden="true" />
                <span className="dchart-legend-name">{slice.name}</span>
                <span className="dchart-legend-share">{sharePercent(slice.share)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
