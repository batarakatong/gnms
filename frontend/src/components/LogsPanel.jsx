export function LogsPanel({ logs }) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Firewall Logs</p>
          <h2>Recent router events</h2>
        </div>
      </div>
      <div className="list-stack">
        {logs.length === 0 ? <div className="empty-state">No log events have been captured yet.</div> : null}
        {logs.slice(0, 12).map((entry, index) => (
          <article key={`${entry.created_at}-${index}`} className="alert-card">
            <div className="alert-title-row">
              <strong>{entry.topic || "router-log"}</strong>
              <span className="pill neutral">{entry.source || "system"}</span>
            </div>
            <p>{entry.message}</p>
            <small>{entry.created_at}</small>
          </article>
        ))}
      </div>
    </section>
  );
}
