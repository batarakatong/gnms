function stringifyValue(value) {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function RawSectionTable({ title, items, preferredColumns = [] }) {
  const rows = Array.isArray(items) ? items : [];
  const derivedColumns = rows.length
    ? Array.from(
        rows.reduce((set, row) => {
          Object.keys(row || {}).forEach((key) => set.add(key));
          return set;
        }, new Set())
      )
    : [];
  const columns = [...preferredColumns.filter((key) => derivedColumns.includes(key)), ...derivedColumns.filter((key) => !preferredColumns.includes(key))].slice(0, 8);

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">RouterOS Section</p>
          <h2>{title}</h2>
        </div>
        <strong>{rows.length}</strong>
      </div>
      {rows.length === 0 ? (
        <div className="empty-state">No records returned for this section.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 100).map((row, index) => (
                <tr key={index}>
                  {columns.map((column) => (
                    <td key={column} className={column.includes("mac") ? "mono" : ""}>
                      {stringifyValue(row?.[column])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
