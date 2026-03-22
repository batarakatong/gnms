import { useMemo, useState } from "react";

const blankForm = {
  ip_address: "",
  mac_address: "",
  hostname: "",
  vendor: "",
  is_known: true
};

export function DeviceTable({ devices, topTalkers, canManage, selectedRouterId, onCreate, onUpdate, onDelete }) {
  const [form, setForm] = useState(blankForm);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const talkerIndex = useMemo(() => new Map(topTalkers.map((item) => [item.subject_id, item])), [topTalkers]);

  function beginEdit(device) {
    setEditingId(device.id);
    setForm({
      ip_address: device.ip_address || "",
      mac_address: device.mac_address || "",
      hostname: device.hostname || "",
      vendor: device.vendor || "",
      is_known: device.is_known
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(blankForm);
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (editingId) {
        await onUpdate(editingId, form);
      } else {
        await onCreate({ ...form, router_id: selectedRouterId });
      }
      resetForm();
    } finally {
      setBusy(false);
    }
  }

  async function remove(deviceId) {
    setBusy(true);
    try {
      await onDelete(deviceId);
      if (editingId === deviceId) {
        resetForm();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Devices</p>
          <h2>Active clients and identities</h2>
        </div>
      </div>

      {canManage ? (
        <form className="device-form" onSubmit={submit}>
          <input placeholder="IP address" value={form.ip_address} onChange={(event) => setForm({ ...form, ip_address: event.target.value })} />
          <input placeholder="MAC address" value={form.mac_address} onChange={(event) => setForm({ ...form, mac_address: event.target.value })} />
          <input placeholder="Hostname" value={form.hostname} onChange={(event) => setForm({ ...form, hostname: event.target.value })} />
          <input placeholder="Vendor" value={form.vendor} onChange={(event) => setForm({ ...form, vendor: event.target.value })} />
          <label className="check">
            <input type="checkbox" checked={form.is_known} onChange={(event) => setForm({ ...form, is_known: event.target.checked })} />
            Known device
          </label>
          <div className="device-form-actions">
            <button type="submit" disabled={busy || !selectedRouterId}>{editingId ? "Update Device" : "Add Device"}</button>
            {editingId ? (
              <button type="button" className="ghost" onClick={resetForm}>
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      ) : null}

      <div className="table-wrap desktop-only">
        <table>
          <thead>
            <tr>
              <th>Hostname</th>
              <th>IP</th>
              <th>MAC</th>
              <th>Vendor</th>
              <th>Bandwidth</th>
              {canManage ? <th>Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {devices.map((device) => {
              const traffic = talkerIndex.get(device.mac_address);
              return (
                <tr key={device.id}>
                  <td>{device.hostname || "-"}</td>
                  <td>{device.ip_address || "-"}</td>
                  <td className="mono">{device.mac_address}</td>
                  <td>{device.vendor || "-"}</td>
                  <td>{traffic ? `${Math.round((traffic.rx_bps + traffic.tx_bps) / 1000)} Kbps` : "-"}</td>
                  {canManage ? (
                    <td>
                      <div className="row-actions">
                        <button type="button" className="ghost small-btn" onClick={() => beginEdit(device)}>Edit</button>
                        <button type="button" className="danger-btn small-btn" onClick={() => remove(device.id)}>Delete</button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mobile-device-list mobile-only">
        {devices.map((device) => {
          const traffic = talkerIndex.get(device.mac_address);
          return (
            <article key={device.id} className="mobile-device-card">
              <div className="mobile-device-head">
                <strong>{device.hostname || "Unnamed device"}</strong>
                <span className={`pill ${device.is_known ? "ok" : "warning"}`}>{device.is_known ? "known" : "unknown"}</span>
              </div>
              <p>IP: {device.ip_address || "-"}</p>
              <p className="mono">MAC: {device.mac_address}</p>
              <p>Vendor: {device.vendor || "-"}</p>
              <p>Bandwidth: {traffic ? `${Math.round((traffic.rx_bps + traffic.tx_bps) / 1000)} Kbps` : "-"}</p>
              {canManage ? (
                <div className="row-actions">
                  <button type="button" className="ghost small-btn" onClick={() => beginEdit(device)}>Edit</button>
                  <button type="button" className="danger-btn small-btn" onClick={() => remove(device.id)}>Delete</button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
