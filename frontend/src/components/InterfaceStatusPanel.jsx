function formatRate(value) {
  const numeric = Number(value || 0);
  if (numeric >= 1_000_000_000) return `${(numeric / 1_000_000_000).toFixed(2)} Gbps`;
  if (numeric >= 1_000_000) return `${(numeric / 1_000_000).toFixed(2)} Mbps`;
  if (numeric >= 1_000) return `${(numeric / 1_000).toFixed(1)} Kbps`;
  return `${numeric.toFixed(0)} bps`;
}

export function InterfaceStatusPanel({ interfaces, ethernet, bridgePorts }) {
  const enriched = interfaces.map((item) => {
    const eth = ethernet.find((row) => row.name === item.name) || {};
    const bridge = bridgePorts.find((row) => row.interface === item.name) || {};
    return {
      ...item,
      speed: eth.speed || bridge["path-cost"] || "-",
      status: item.running ? "UP" : item.disabled ? "DISABLED" : "DOWN"
    };
  });

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Interfaces</p>
          <h2>Interface status matrix</h2>
        </div>
      </div>
      <div className="table-wrap desktop-only">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Status</th>
              <th>RX</th>
              <th>TX</th>
              <th>Speed / Cost</th>
              <th>Packets</th>
            </tr>
          </thead>
          <tbody>
            {enriched.map((item) => (
              <tr key={item.name}>
                <td>{item.name}</td>
                <td>
                  <span className={`pill ${item.status === "UP" ? "ok" : item.status === "DISABLED" ? "warning" : "danger"}`}>
                    {item.status}
                  </span>
                </td>
                <td>{formatRate(item.rx_bps)}</td>
                <td>{formatRate(item.tx_bps)}</td>
                <td>{item.speed}</td>
                <td>{item.rx_packets}/{item.tx_packets}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mobile-device-list mobile-only">
        {enriched.map((item) => (
          <article key={item.name} className="mobile-device-card">
            <div className="mobile-device-head">
              <strong>{item.name}</strong>
              <span className={`pill ${item.status === "UP" ? "ok" : item.status === "DISABLED" ? "warning" : "danger"}`}>
                {item.status}
              </span>
            </div>
            <p>RX: {formatRate(item.rx_bps)}</p>
            <p>TX: {formatRate(item.tx_bps)}</p>
            <p>Packets: {item.rx_packets}/{item.tx_packets}</p>
            <p>Speed/Cost: {item.speed}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
