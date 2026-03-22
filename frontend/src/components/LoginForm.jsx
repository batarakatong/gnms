import { useState } from "react";

export function LoginForm({ onLogin, loading, error }) {
  const [credentials, setCredentials] = useState({ username: "admin", password: "admin123!" });

  function submit(event) {
    event.preventDefault();
    onLogin(credentials);
  }

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-wordmark">
          <strong className="wordmark-primary">GREENTECH</strong>
          <span className="wordmark-secondary">GNMS | Network Monitoring System</span>
        </div>
        <h1>GNMS for router telemetry, threat detection, and live response.</h1>
        <p className="muted">
          Authenticate to inspect MikroTik connections, DHCP leases, ARP data, firewall logs, and active threat alerts.
        </p>
        <form onSubmit={submit} className="login-form">
          <label>
            Username
            <input
              value={credentials.username}
              onChange={(event) => setCredentials({ ...credentials, username: event.target.value })}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={credentials.password}
              onChange={(event) => setCredentials({ ...credentials, password: event.target.value })}
            />
          </label>
          {error ? <div className="error-banner">{error}</div> : null}
          <button type="submit" disabled={loading}>
            {loading ? "Signing in..." : "Enter Console"}
          </button>
        </form>
        <footer className="app-footer login-footer">Copyright Greentech | 2026</footer>
      </div>
    </div>
  );
}
