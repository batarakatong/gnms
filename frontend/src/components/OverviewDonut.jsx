import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

export function OverviewDonut({ title, subtitle, total, items }) {
  return (
    <section className="panel overview-donut">
      <div className="panel-header">
        <div>
          <p className="eyebrow">{subtitle}</p>
          <h2>{title}</h2>
        </div>
      </div>
      <div className="donut-layout">
        <div className="donut-chart">
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <Pie
                data={items.filter((item) => item.value > 0)}
                dataKey="value"
                nameKey="label"
                innerRadius={82}
                outerRadius={116}
                stroke="none"
                paddingAngle={2}
              >
                {items.map((item) => (
                  <Cell key={item.label} fill={item.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ background: "#252525", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 8 }}
                formatter={(value) => [value, "Objects"]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="donut-center">
            <strong>{total}</strong>
            <span>Total</span>
          </div>
        </div>
        <div className="donut-legend">
          {items.map((item) => (
            <div key={item.label} className="legend-row">
              <span className="legend-chip" style={{ background: item.color }} />
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
