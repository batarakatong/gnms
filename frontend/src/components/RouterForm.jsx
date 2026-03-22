import { useState } from "react";

const defaultForm = {
  name: "",
  host: "",
  port: 8728,
  username: "admin",
  password: "",
  use_ssl: false,
  use_rest: false,
  verify_ssl: true,
  enabled: true,
  auto_block_enabled: false,
  hotspot_enabled: false,
  wifi_enabled: false,
  poll_interval_seconds: 10
};

export function RouterForm({ onSubmit, busy }) {
  const [form, setForm] = useState(defaultForm);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function submit(event) {
    event.preventDefault();
    onSubmit(form);
  }

  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">MikroTik</p>
          <h2>Register router</h2>
        </div>
      </div>
      <form className="router-form" onSubmit={submit}>
        <input placeholder="Name" value={form.name} onChange={(event) => update("name", event.target.value)} />
        <input placeholder="IP / Host" value={form.host} onChange={(event) => update("host", event.target.value)} />
        <input type="number" placeholder="Port" value={form.port} onChange={(event) => update("port", Number(event.target.value))} />
        <input placeholder="Username" value={form.username} onChange={(event) => update("username", event.target.value)} />
        <input type="password" placeholder="Password" value={form.password} onChange={(event) => update("password", event.target.value)} />
        <input type="number" placeholder="Poll interval" value={form.poll_interval_seconds} onChange={(event) => update("poll_interval_seconds", Number(event.target.value))} />
        <label className="check"><input type="checkbox" checked={form.use_ssl} onChange={(event) => update("use_ssl", event.target.checked)} />SSL</label>
        <label className="check"><input type="checkbox" checked={form.use_rest} onChange={(event) => update("use_rest", event.target.checked)} />REST</label>
        <label className="check"><input type="checkbox" checked={form.auto_block_enabled} onChange={(event) => update("auto_block_enabled", event.target.checked)} />Auto-block</label>
        <label className="check"><input type="checkbox" checked={form.hotspot_enabled} onChange={(event) => update("hotspot_enabled", event.target.checked)} />Hotspot</label>
        <label className="check"><input type="checkbox" checked={form.wifi_enabled} onChange={(event) => update("wifi_enabled", event.target.checked)} />WiFi clients</label>
        <button type="submit" disabled={busy}>{busy ? "Saving..." : "Add Router"}</button>
      </form>
    </section>
  );
}
