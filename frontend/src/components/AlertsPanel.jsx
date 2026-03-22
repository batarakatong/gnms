const severityClass = {
  low: "neutral",
  medium: "warning",
  high: "danger",
  critical: "critical"
};

export function AlertsPanel({ alerts }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Alerts</p>
          <h2>Threat queue</h2>
        </div>
      </div>
      <div className="list-stack">
        {alerts.length === 0 ? <div className="empty-state">No alerts detected in the current polling window.</div> : null}
        {alerts.map((alert, index) => (
          <article key={`${alert.title}-${index}`} className="alert-card">
            <div className="alert-title-row">
              <strong>{alert.title}</strong>
              <span className={`pill ${severityClass[alert.severity] || "neutral"}`}>{alert.severity}</span>
            </div>
            <p>{alert.description}</p>
            <small>{alert.source_ip || alert.device_mac || "network-wide signal"}</small>
          </article>
        ))}
      </div>
    </section>
  );
}
