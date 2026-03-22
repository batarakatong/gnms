export function StatCard({ label, value, accent, helper }) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span className={`status-dot ${accent || ""}`} />
        <span>{label}</span>
      </div>
      <strong>{value}</strong>
      <p>{helper}</p>
    </article>
  );
}
