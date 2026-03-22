import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from "recharts";

export function GaugeCard({ title, value, max = 100, unit = "%", color = "#8fd14f", subtitle }) {
  const safeMax = max > 0 ? max : 100;
  const safeValue = Number.isFinite(Number(value)) ? Number(value) : 0;
  const bounded = Math.max(0, Math.min(safeValue, safeMax));
  const data = [{ value: bounded, fill: color }];

  return (
    <section className="panel gauge-card">
      <div className="panel-header compact">
        <div>
          <p className="eyebrow">Live Metric</p>
          <h2>{title}</h2>
        </div>
      </div>
      <div className="gauge-chart-shell">
        <ResponsiveContainer width="100%" height={180}>
          <RadialBarChart data={data} innerRadius="72%" outerRadius="100%" startAngle={210} endAngle={-30}>
            <PolarAngleAxis type="number" domain={[0, safeMax]} tick={false} />
            <RadialBar background clockWise dataKey="value" cornerRadius={18} />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="gauge-center">
          <strong>
            {bounded}
            <span>{unit}</span>
          </strong>
          <small>{subtitle || `max ${safeMax}${unit}`}</small>
        </div>
      </div>
    </section>
  );
}
