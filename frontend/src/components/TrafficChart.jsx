import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

function compactBits(value) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)} G`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} K`;
  return `${value.toFixed(0)}`;
}

export function TrafficChart({ traffic }) {
  const chartData = traffic
    .slice()
    .reverse()
    .map((item, index) => ({
      index,
      label: item.subject_id,
      time: new Date(item.sampled_at).toLocaleTimeString(),
      rx: Number(item.rx_bps || 0),
      tx: Number(item.tx_bps || 0)
    }));

  return (
    <section className="panel chart-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Traffic Flow</p>
          <h2>Recent bandwidth activity</h2>
        </div>
      </div>
      <div className="chart-wrap">
        <ResponsiveContainer width="100%" height={280}>
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="rxFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#67f7c2" stopOpacity={0.7} />
                <stop offset="100%" stopColor="#67f7c2" stopOpacity={0.03} />
              </linearGradient>
              <linearGradient id="txFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffb454" stopOpacity={0.6} />
                <stop offset="100%" stopColor="#ffb454" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />
            <XAxis dataKey="time" tick={{ fill: "#9cb0c9", fontSize: 12 }} />
            <YAxis tickFormatter={compactBits} tick={{ fill: "#9cb0c9", fontSize: 12 }} />
            <Tooltip
              contentStyle={{ background: "#0c1726", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 14 }}
              formatter={(value) => [`${compactBits(Number(value))} bps`, ""]}
            />
            <Area type="monotone" dataKey="rx" stroke="#67f7c2" fill="url(#rxFill)" strokeWidth={2} />
            <Area type="monotone" dataKey="tx" stroke="#ffb454" fill="url(#txFill)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
