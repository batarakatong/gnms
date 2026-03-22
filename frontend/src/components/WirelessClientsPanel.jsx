import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function WirelessClientsPanel({ wifiClients, wirelessInterfaces }) {
  const chartData = wifiClients.slice(0, 10).map((client) => ({
    client: client["mac-address"] || client.interface || "client",
    signal: Number(String(client["signal-strength"] || "0").replace(/[^\d-]/g, "")) || 0,
    tx: Number(String(client["tx-rate"] || "0").replace(/[^\d.]/g, "")) || 0,
    rx: Number(String(client["rx-rate"] || "0").replace(/[^\d.]/g, "")) || 0
  }));

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Wireless</p>
          <h2>WiFi clients and radio metrics</h2>
        </div>
      </div>
      <div className="wireless-summary">
        <div className="metric-row compact-card"><span>Clients</span><strong>{wifiClients.length}</strong></div>
        <div className="metric-row compact-card"><span>Interfaces</span><strong>{wirelessInterfaces.length}</strong></div>
        <div className="metric-row compact-card"><span>Strongest Signal</span><strong>{chartData[0]?.signal || "n/a"} dBm</strong></div>
      </div>
      <div className="timeseries-wrap">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="client" hide />
            <YAxis tick={{ fill: "var(--muted)", fontSize: 11 }} />
            <Tooltip
              contentStyle={{
                background: "var(--panel)",
                border: "1px solid var(--line-strong)",
                color: "var(--text)"
              }}
            />
            <Bar dataKey="signal" fill="var(--green)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Client</th>
              <th>Signal</th>
              <th>TX rate</th>
              <th>RX rate</th>
            </tr>
          </thead>
          <tbody>
            {wifiClients.slice(0, 10).map((client, index) => (
              <tr key={`${client["mac-address"]}-${index}`}>
                <td className="mono">{client["mac-address"] || "-"}</td>
                <td>{client["signal-strength"] || "-"}</td>
                <td>{client["tx-rate"] || "-"}</td>
                <td>{client["rx-rate"] || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
