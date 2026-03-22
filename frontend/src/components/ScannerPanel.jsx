import { useState } from "react";

export function ScannerPanel({ onPingSweep, onPortScan, onDns, onWhois, onIntel, onExternal, onSpeedtest, results, busy }) {
  const [network, setNetwork] = useState("192.168.88.0/24");
  const [scanHost, setScanHost] = useState("192.168.88.1");
  const [ports, setPorts] = useState("22,80,443,3389,8291");
  const [intelTarget, setIntelTarget] = useState("8.8.8.8");

  return (
    <section className="panel scanner-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Built-in Tools</p>
          <h2>Scanner and threat intel</h2>
        </div>
      </div>
      <div className="scanner-grid">
        <div className="scanner-card">
          <h3>Ping sweep</h3>
          <input value={network} onChange={(event) => setNetwork(event.target.value)} />
          <button disabled={busy} onClick={() => onPingSweep(network)}>Run sweep</button>
        </div>
        <div className="scanner-card">
          <h3>Port scan</h3>
          <input value={scanHost} onChange={(event) => setScanHost(event.target.value)} />
          <input value={ports} onChange={(event) => setPorts(event.target.value)} />
          <button disabled={busy} onClick={() => onPortScan(scanHost, ports)}>Scan ports</button>
        </div>
        <div className="scanner-card">
          <h3>DNS lookup</h3>
          <input value={intelTarget} onChange={(event) => setIntelTarget(event.target.value)} />
          <button disabled={busy} onClick={() => onDns(intelTarget)}>Resolve DNS</button>
        </div>
        <div className="scanner-card">
          <h3>WHOIS</h3>
          <input value={intelTarget} onChange={(event) => setIntelTarget(event.target.value)} />
          <button disabled={busy} onClick={() => onWhois(intelTarget)}>Fetch WHOIS</button>
        </div>
        <div className="scanner-card">
          <h3>Threat intel</h3>
          <input value={intelTarget} onChange={(event) => setIntelTarget(event.target.value)} />
          <button disabled={busy} onClick={() => onIntel(intelTarget)}>Lookup</button>
        </div>
        <div className="scanner-card">
          <h3>External exposure</h3>
          <button disabled={busy} onClick={() => onExternal(ports)}>Check public IP</button>
        </div>
        <div className="scanner-card">
          <h3>Internet speedtest</h3>
          <button disabled={busy} onClick={() => onSpeedtest()}>Run speedtest</button>
        </div>
      </div>
      <pre className="result-console">{results ? JSON.stringify(results, null, 2) : "Tool output will appear here."}</pre>
    </section>
  );
}
