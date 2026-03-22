export function NetworkMap({ networkMap }) {
  const nodes = networkMap?.nodes || [];
  const links = networkMap?.links || [];
  const router = nodes[0];
  const deviceNodes = nodes.slice(1);
  const width = 520;
  const height = 300;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = 100;

  const positioned = deviceNodes.map((node, index) => {
    const angle = (Math.PI * 2 * index) / Math.max(deviceNodes.length, 1);
    return {
      ...node,
      x: centerX + Math.cos(angle) * radius * 1.35,
      y: centerY + Math.sin(angle) * radius
    };
  });

  return (
    <section className="panel map-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Network Map</p>
          <h2>Observed topology</h2>
        </div>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="network-map">
        <defs>
          <radialGradient id="routerGlow">
            <stop offset="0%" stopColor="#ffb454" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#ffb454" stopOpacity="0.1" />
          </radialGradient>
        </defs>
        <circle cx={centerX} cy={centerY} r="48" fill="url(#routerGlow)" />
        <circle cx={centerX} cy={centerY} r="26" className="router-node" />
        <text x={centerX} y={centerY + 4} textAnchor="middle" className="map-label">
          {router?.id || "Router"}
        </text>
        {positioned.map((node) => {
          const link = links.find((item) => item.target === node.id);
          return (
            <g key={node.id}>
              <line x1={centerX} y1={centerY} x2={node.x} y2={node.y} className="map-link" />
              <circle cx={node.x} cy={node.y} r="18" className="device-node" />
              <text x={node.x} y={node.y - 26} textAnchor="middle" className="map-secondary">
                {link?.ip || node.mac}
              </text>
              <text x={node.x} y={node.y + 4} textAnchor="middle" className="map-label small">
                {String(node.id).slice(0, 10)}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
