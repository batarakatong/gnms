import { useEffect, useMemo, useState } from "react";

import { AlertsPanel } from "./components/AlertsPanel";
import { DeviceTable } from "./components/DeviceTable";
import { GaugeCard } from "./components/GaugeCard";
import { InterfaceStatusPanel } from "./components/InterfaceStatusPanel";
import { LoginForm } from "./components/LoginForm";
import { LogsPanel } from "./components/LogsPanel";
import { NetworkMap } from "./components/NetworkMap";
import { OverviewDonut } from "./components/OverviewDonut";
import { RawSectionTable } from "./components/RawSectionTable";
import { RouterForm } from "./components/RouterForm";
import { ScannerPanel } from "./components/ScannerPanel";
import { StatCard } from "./components/StatCard";
import { TimeseriesPanel } from "./components/TimeseriesPanel";
import { TrafficChart } from "./components/TrafficChart";
import { useDashboardSocket } from "./hooks/useDashboardSocket";
import { WirelessClientsPanel } from "./components/WirelessClientsPanel";
import { api } from "./services/api";

const navItems = ["Home", "Devices", "Sensors", "Alarms", "Maps", "Reports", "Logs", "Setup"];

function formatRate(value) {
  const numeric = Number(value || 0);
  if (numeric >= 1_000_000_000) return `${(numeric / 1_000_000_000).toFixed(2)} Gbps`;
  if (numeric >= 1_000_000) return `${(numeric / 1_000_000).toFixed(2)} Mbps`;
  if (numeric >= 1_000) return `${(numeric / 1_000).toFixed(1)} Kbps`;
  return `${numeric.toFixed(0)} bps`;
}

function flattenRouters(payload, routerConfigs) {
  const snapshots = payload?.routers || [];
  const snapshotMap = Object.fromEntries(snapshots.map((snapshot) => [snapshot.summary?.router_name, snapshot]));
  const allAlerts = snapshots.flatMap((router) => router.alerts || []);
  const allDevices = snapshots.flatMap((router) => router.devices || []);
  const allTraffic = snapshots.flatMap((router) => router.traffic || []);
  const allTopTalkers = snapshots.flatMap((router) => router.top_talkers || []);
  const allLogs = snapshots.flatMap((router) => router.logs || []);
  const allConnections = snapshots.flatMap((router) => router.connections || []);
  const allInterfaces = snapshots.flatMap((router) => router.interfaces || []);

  const alertCounts = {
    critical: allAlerts.filter((item) => item.severity === "critical").length,
    high: allAlerts.filter((item) => item.severity === "high").length,
    medium: allAlerts.filter((item) => item.severity === "medium").length,
    low: allAlerts.filter((item) => item.severity === "low").length
  };

  const sensorTotal = allDevices.length + allInterfaces.length + routerConfigs.length;
  const sensorStatus = {
    up: Math.max(sensorTotal - alertCounts.critical - alertCounts.high - alertCounts.medium, 0),
    warning: alertCounts.medium,
    down: alertCounts.critical + alertCounts.high,
    paused: routerConfigs.filter((item) => !item.enabled).length,
    unknown: Math.max(routerConfigs.length - snapshots.length, 0)
  };

  const connectionStates = allConnections.reduce(
    (state, connection) => {
      const raw = String(connection["tcp-state"] || connection["connection-state"] || "").toLowerCase();
      if (raw.includes("established")) state.established += 1;
      else if (raw.includes("new") || raw.includes("syn")) state.new += 1;
      else if (raw.includes("related")) state.related += 1;
      else state.other += 1;
      return state;
    },
    { established: 0, new: 0, related: 0, other: 0 }
  );

  return {
    snapshots,
    snapshotMap,
    alerts: allAlerts,
    devices: allDevices,
    logs: allLogs,
    traffic: allTraffic,
    topTalkers: allTopTalkers.sort((a, b) => (b.total_bytes || 0) - (a.total_bytes || 0)),
    connections: allConnections,
    interfaces: allInterfaces,
    summary: {
      routers: routerConfigs.length,
      activeRouters: snapshots.length,
      devices: allDevices.length,
      connections: allConnections.length,
      interfaces: allInterfaces.length,
      totalBandwidth: allInterfaces.reduce((sum, item) => sum + Number(item.rx_bps || 0) + Number(item.tx_bps || 0), 0),
      sensorTotal
    },
    alertCounts,
    sensorStatus,
    connectionStates
  };
}

function RouterSelector({ routers, selectedRouterId, onChange }) {
  return (
    <div className="router-selector">
      <span>Router</span>
      <select value={selectedRouterId || ""} onChange={(event) => onChange(Number(event.target.value) || null)}>
        {routers.map((router) => (
          <option key={router.id} value={router.id}>
            {router.name} ({router.host})
          </option>
        ))}
      </select>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("nsm_token") || "");
  const [theme, setTheme] = useState(localStorage.getItem("gnms_theme") || "dark");
  const [user, setUser] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [routers, setRouters] = useState([]);
  const [reportsSummary, setReportsSummary] = useState(null);
  const [latestSpeedtest, setLatestSpeedtest] = useState(null);
  const [loginError, setLoginError] = useState("");
  const [loading, setLoading] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanResults, setScanResults] = useState(null);
  const [activeMenu, setActiveMenu] = useState("Home");
  const [selectedRouterId, setSelectedRouterId] = useState(null);
  const [selectedSection, setSelectedSection] = useState("system_resource");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("gnms_theme", theme);
  }, [theme]);

  async function bootstrap(authToken) {
    const [profile, board, routerList, summary] = await Promise.all([
      api.me(authToken),
      api.dashboard(authToken),
      api.routers(authToken),
      api.summary(authToken)
    ]);
    setUser(profile);
    setDashboard(board);
    setRouters(routerList);
    setReportsSummary(summary);
    setSelectedRouterId((current) => current || routerList[0]?.id || null);
  }

  useEffect(() => {
    if (!token) return;
    bootstrap(token).catch((error) => {
      setLoginError(error.message);
      setToken("");
      localStorage.removeItem("nsm_token");
    });
  }, [token]);

  useDashboardSocket(token, (message) => {
    if (message.type !== "snapshot" || !message.payload) return;
    setDashboard((current) => {
      const existing = current?.routers || [];
      const next = [...existing];
      const index = next.findIndex((item) => item.summary?.router_name === message.payload.summary?.router_name);
      if (index >= 0) next[index] = message.payload;
      else next.unshift(message.payload);
      return { timestamp: new Date().toISOString(), routers: next };
    });
  });

  const metrics = useMemo(() => flattenRouters(dashboard, routers), [dashboard, routers]);
  const selectedRouter = routers.find((router) => router.id === selectedRouterId) || routers[0] || null;
  const selectedSnapshot = selectedRouter ? metrics.snapshotMap[selectedRouter.name] : metrics.snapshots[0];
  const selectedSections = selectedSnapshot?.raw_sections || {};
  const selectedSectionCounts = Object.entries(selectedSnapshot?.section_counts || {}).sort((a, b) => b[1] - a[1]);
  const selectedInterfaces = selectedSnapshot?.interfaces || [];
  const selectedAlerts = selectedSnapshot?.alerts || [];
  const selectedLogs = selectedSnapshot?.logs || [];
  const selectedDevices = selectedSnapshot?.devices || [];
  const selectedTopTalkers = selectedSnapshot?.top_talkers || [];
  const selectedConnections = selectedSnapshot?.connections || [];
  const selectedRoutes = selectedSections.routes || [];
  const selectedNeighbors = selectedSections.neighbors || [];
  const selectedHealth = selectedSections.system_health || [];
  const selectedResource = (selectedSections.system_resource || [{}])[0];
  const selectedPackages = selectedSections.packages || [];
  const selectedServices = selectedSections.services || [];
  const selectedEthernet = selectedSections.ethernet || [];
  const selectedBridgePorts = selectedSections.bridge_ports || [];
  const selectedWirelessInterfaces = selectedSections.wireless_interfaces || [];
  const selectedQueueSimple = selectedSections.queue_simple || [];
  const selectedQueueTree = selectedSections.queue_tree || [];
  const selectedWifiClients = selectedSnapshot?.wifi_clients || [];
  const memoryUsedPercent = selectedResource["total-memory"]
    ? Math.round(((Number(selectedResource["total-memory"]) - Number(selectedResource["free-memory"] || 0)) / Number(selectedResource["total-memory"])) * 100)
    : 0;
  const storageUsedPercent = selectedResource["total-hdd-space"]
    ? Math.round(((Number(selectedResource["total-hdd-space"]) - Number(selectedResource["free-hdd-space"] || 0)) / Number(selectedResource["total-hdd-space"])) * 100)
    : 0;
  const temperatureValue = Number(String(selectedHealth[0]?.value || "0").replace(/[^\d.]/g, "")) || 0;

  const interfaceSeriesMap = (selectedSnapshot?.traffic || [])
    .filter((entry) => entry.subject_type === "interface")
    .reduce((acc, entry) => {
      const time = new Date(entry.sampled_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const existing = acc[time] || { time };
      existing[`${entry.subject_id}-rx`] = Math.round(Number(entry.rx_bps || 0) / 1000);
      existing[`${entry.subject_id}-tx`] = Math.round(Number(entry.tx_bps || 0) / 1000);
      acc[time] = existing;
      return acc;
    }, {});
  const interfaceSeries = Object.values(interfaceSeriesMap).slice(-12);
  const interfaceLineDefs = selectedInterfaces.slice(0, 3).flatMap((item, index) => [
    { key: `${item.name}-rx`, label: `${item.name} RX`, color: ["#5bb7ff", "#ffd15b", "#8fd14f"][index % 3] },
    { key: `${item.name}-tx`, label: `${item.name} TX`, color: ["#3a8ad1", "#f59e0b", "#22c55e"][index % 3] }
  ]);

  useEffect(() => {
    if (!selectedSectionCounts.length) return;
    if (!selectedSections[selectedSection]) {
      setSelectedSection(selectedSectionCounts[0][0]);
    }
  }, [selectedSection, selectedSectionCounts, selectedSections]);

  async function handleLogin(credentials) {
    setLoading(true);
    setLoginError("");
    try {
      const response = await api.login(credentials);
      localStorage.setItem("nsm_token", response.access_token);
      setToken(response.access_token);
    } catch (error) {
      setLoginError(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleAddRouter(payload) {
    setLoading(true);
    try {
      await api.createRouter(token, payload);
      await bootstrap(token);
    } finally {
      setLoading(false);
    }
  }

  async function runScanner(action) {
    setScanBusy(true);
    try {
      setScanResults(await action());
    } finally {
      setScanBusy(false);
    }
  }

  async function downloadPdf() {
    const blob = await api.summaryPdf(token);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "network-security-summary.pdf";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function runSpeedtest() {
    setScanBusy(true);
    try {
      const result = await api.speedtest(token);
      setLatestSpeedtest(result);
      setScanResults(result);
    } finally {
      setScanBusy(false);
    }
  }

  async function handleCreateDevice(payload) {
    await api.createDevice(token, payload);
    await bootstrap(token);
  }

  async function handleUpdateDevice(deviceId, payload) {
    await api.updateDevice(token, deviceId, payload);
    await bootstrap(token);
  }

  async function handleDeleteDevice(deviceId) {
    await api.deleteDevice(token, deviceId);
    await bootstrap(token);
  }

  if (!token) {
    return <LoginForm onLogin={handleLogin} loading={loading} error={loginError} />;
  }

  const renderHome = () => (
    <>
      <section className="stats-grid">
        <StatCard label="Monitored Objects" value={metrics.summary.sensorTotal} accent="green" helper="Routers, interfaces, and clients" />
        <StatCard label="Current Alarms" value={metrics.alerts.length} accent="red" helper="Detected issues and threats" />
        <StatCard label="Active Connections" value={metrics.summary.connections} accent="amber" helper="Firewall connection records" />
        <StatCard label="Observed Throughput" value={formatRate(metrics.summary.totalBandwidth)} accent="green" helper="Aggregate router load" />
      </section>

      <section className="advanced-grid">
        <section className="panel system-facts-panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">System</p>
              <h2>Router facts and identity</h2>
            </div>
          </div>
          <div className="facts-grid">
            <div className="fact-card"><span>System time</span><strong>{selectedResource["uptime"] || "-"}</strong></div>
            <div className="fact-card"><span>Board</span><strong>{selectedResource["board-name"] || "-"}</strong></div>
            <div className="fact-card"><span>Software</span><strong>{selectedResource["version"] || "-"}</strong></div>
            <div className="fact-card"><span>Packages</span><strong>{selectedPackages.length}</strong></div>
            <div className="fact-card"><span>Services</span><strong>{selectedServices.length}</strong></div>
            <div className="fact-card"><span>Neighbors</span><strong>{selectedNeighbors.length}</strong></div>
            <div className="fact-card"><span>Routes</span><strong>{selectedRoutes.length}</strong></div>
            <div className="fact-card"><span>Queues</span><strong>{selectedQueueSimple.length + selectedQueueTree.length}</strong></div>
          </div>
        </section>
        <GaugeCard title="CPU Load" value={selectedSnapshot?.summary?.cpu_load || 0} max={100} unit="%" color="var(--green)" subtitle="router utilization" />
        <GaugeCard title="RAM Used" value={memoryUsedPercent} max={100} unit="%" color="var(--blue)" subtitle="memory pressure" />
        <GaugeCard title="Storage Used" value={storageUsedPercent} max={100} unit="%" color="var(--yellow)" subtitle="hdd usage" />
        <GaugeCard title="CPU Temp" value={temperatureValue || 0} max={120} unit="C" color="var(--red)" subtitle="system health probe" />
      </section>

      <section className="overview-grid">
        <OverviewDonut
          title="All Monitored Objects"
          subtitle="Sensor Health"
          total={metrics.summary.sensorTotal}
          items={[
            { label: "Up", value: metrics.sensorStatus.up, color: "#b7d631" },
            { label: "Warning", value: metrics.sensorStatus.warning, color: "#ffc61a" },
            { label: "Down", value: metrics.sensorStatus.down, color: "#e61b23" },
            { label: "Paused", value: metrics.sensorStatus.paused, color: "#4a79b8" },
            { label: "Unknown", value: metrics.sensorStatus.unknown, color: "#8a8d92" }
          ]}
        />
        <OverviewDonut
          title="Current Alarm Mix"
          subtitle="Severity Split"
          total={metrics.alerts.length}
          items={[
            { label: "Critical", value: metrics.alertCounts.critical, color: "#ff5370" },
            { label: "High", value: metrics.alertCounts.high, color: "#e61b23" },
            { label: "Medium", value: metrics.alertCounts.medium, color: "#ffc61a" },
            { label: "Low", value: metrics.alertCounts.low, color: "#69c0ff" }
          ]}
        />
        <section className="panel overview-side">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Router Status</p>
              <h2>{selectedRouter?.name || "No router selected"}</h2>
            </div>
          </div>
          <div className="metric-list">
            <div className="metric-row"><span>Identity</span><strong>{selectedSnapshot?.summary?.identity || "-"}</strong></div>
            <div className="metric-row"><span>CPU Load</span><strong>{selectedSnapshot?.summary?.cpu_load || 0}%</strong></div>
            <div className="metric-row"><span>Free Memory</span><strong>{selectedSnapshot?.summary?.free_memory || "-"}</strong></div>
            <div className="metric-row"><span>Uptime</span><strong>{selectedSnapshot?.summary?.uptime || "-"}</strong></div>
          </div>
          <div className="connection-state-grid">
            <div className="state-box ok"><span>Established</span><strong>{metrics.connectionStates.established}</strong></div>
            <div className="state-box warning"><span>New</span><strong>{metrics.connectionStates.new}</strong></div>
            <div className="state-box neutral"><span>Related</span><strong>{metrics.connectionStates.related}</strong></div>
            <div className="state-box danger"><span>Other</span><strong>{metrics.connectionStates.other}</strong></div>
          </div>
        </section>
      </section>

      <section className="content-grid">
        <TimeseriesPanel
          title="Network traffic trend"
          subtitle="Interface timeseries"
          data={interfaceSeries}
          lines={interfaceLineDefs}
          valueFormatter={(value) => `${value} Kbps`}
        />
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Internet Test</p>
              <h2>Latest speedtest</h2>
            </div>
            <button onClick={runSpeedtest} disabled={scanBusy}>{scanBusy ? "Running..." : "Run test"}</button>
          </div>
          <div className="facts-grid">
            <div className="fact-card"><span>Download</span><strong>{latestSpeedtest ? `${latestSpeedtest.download_mbps.toFixed(2)} Mbps` : "-"}</strong></div>
            <div className="fact-card"><span>Upload</span><strong>{latestSpeedtest ? `${latestSpeedtest.upload_mbps.toFixed(2)} Mbps` : "-"}</strong></div>
            <div className="fact-card"><span>Ping</span><strong>{latestSpeedtest ? `${latestSpeedtest.ping_ms} ms` : "-"}</strong></div>
            <div className="fact-card"><span>Server</span><strong>{latestSpeedtest?.server?.name || "-"}</strong></div>
          </div>
          <pre className="result-console compact-console">
            {latestSpeedtest ? JSON.stringify(latestSpeedtest, null, 2) : "No speedtest executed yet."}
          </pre>
        </section>
      </section>

      <section className="content-grid">
        <TrafficChart traffic={selectedSnapshot?.traffic || []} />
        <NetworkMap networkMap={selectedSnapshot?.network_map || { nodes: [], links: [] }} />
      </section>

      <section className="content-grid">
        <InterfaceStatusPanel interfaces={selectedInterfaces} ethernet={selectedEthernet} bridgePorts={selectedBridgePorts} />
        <WirelessClientsPanel wifiClients={selectedWifiClients} wirelessInterfaces={selectedWirelessInterfaces} />
      </section>

      <section className="content-grid">
        <AlertsPanel alerts={selectedAlerts.slice(0, 12)} />
        <LogsPanel logs={selectedLogs} />
      </section>
    </>
  );

  const renderDevices = () => (
    <>
      <DeviceTable
        devices={selectedDevices}
        topTalkers={selectedTopTalkers}
        canManage={user?.role === "admin"}
        selectedRouterId={selectedRouterId}
        onCreate={handleCreateDevice}
        onUpdate={handleUpdateDevice}
        onDelete={handleDeleteDevice}
      />
      <section className="content-grid">
        <RawSectionTable title="DHCP Leases" items={selectedSnapshot?.dhcp_leases || []} preferredColumns={["address", "mac-address", "host-name", "status", "server"]} />
        <RawSectionTable title="ARP Table" items={selectedSnapshot?.arp || []} preferredColumns={["address", "mac-address", "interface", "complete"]} />
      </section>
      <section className="content-grid">
        <RawSectionTable title="Hotspot Users" items={selectedSnapshot?.hotspot_users || []} preferredColumns={["user", "address", "mac-address", "uptime", "server"]} />
        <RawSectionTable title="WiFi Clients" items={selectedSnapshot?.wifi_clients || []} preferredColumns={["mac-address", "interface", "signal-strength", "uptime", "tx-rate", "rx-rate"]} />
      </section>
    </>
  );

  const renderSensors = () => (
    <>
      <section className="content-grid">
        <RawSectionTable title="Interface Statistics" items={selectedInterfaces} preferredColumns={["name", "rx_bps", "tx_bps", "rx_packets", "tx_packets", "running"]} />
        <RawSectionTable title="System Health" items={selectedHealth} preferredColumns={["name", "type", "value", "status"]} />
      </section>
      <section className="content-grid">
        <RawSectionTable title="IP Services" items={selectedSections.services || []} preferredColumns={["name", "port", "address", "disabled", "certificate"]} />
        <RawSectionTable title="Simple Queues" items={selectedSections.queue_simple || []} preferredColumns={["name", "target", "max-limit", "packet-marks", "disabled"]} />
      </section>
      <section className="content-grid">
        <RawSectionTable title="PPP Active Sessions" items={selectedSections.ppp_active || []} preferredColumns={["name", "service", "caller-id", "address", "uptime"]} />
        <RawSectionTable title="IPsec Peers" items={selectedSections.ipsec_peers || []} preferredColumns={["address", "profile", "exchange-mode", "passive"]} />
      </section>
    </>
  );

  const renderAlarms = () => (
    <>
      <section className="content-grid">
        <AlertsPanel alerts={selectedAlerts} />
        <RawSectionTable title="Current Connections" items={selectedConnections} preferredColumns={["src-address", "dst-address", "protocol", "tcp-state", "timeout", "orig-bytes", "repl-bytes"]} />
      </section>
      <section className="content-grid">
        <RawSectionTable title="Firewall NAT Rules" items={selectedSections.nat_rules || []} preferredColumns={["chain", "action", "src-address", "dst-address", "to-addresses", "disabled"]} />
        <RawSectionTable title="Firewall Filter Rules" items={selectedSections.filter_rules || []} preferredColumns={["chain", "action", "protocol", "src-address", "dst-address", "dst-port", "disabled"]} />
      </section>
      <section className="content-grid">
        <RawSectionTable title="Firewall Mangle Rules" items={selectedSections.mangle_rules || []} preferredColumns={["chain", "action", "new-packet-mark", "src-address", "dst-address", "disabled"]} />
        <RawSectionTable title="Address Lists" items={selectedSections.address_lists || []} preferredColumns={["list", "address", "timeout", "comment", "dynamic"]} />
      </section>
    </>
  );

  const renderMaps = () => (
    <>
      <section className="content-grid">
        <NetworkMap networkMap={selectedSnapshot?.network_map || { nodes: [], links: [] }} />
        <RawSectionTable title="Neighbors" items={selectedNeighbors} preferredColumns={["address", "identity", "platform", "version", "interface"]} />
      </section>
      <section className="content-grid">
        <RawSectionTable title="Routes" items={selectedRoutes} preferredColumns={["dst-address", "gateway", "distance", "routing-table", "active", "static"]} />
        <RawSectionTable title="IP Addresses" items={selectedSections.addresses || []} preferredColumns={["address", "network", "interface", "disabled"]} />
      </section>
      <section className="content-grid">
        <RawSectionTable title="Bridge Hosts" items={selectedSections.bridge_hosts || []} preferredColumns={["mac-address", "on-interface", "bridge", "age"]} />
        <RawSectionTable title="Ethernet Ports" items={selectedSections.ethernet || []} preferredColumns={["name", "mac-address", "auto-negotiation", "speed", "full-duplex"]} />
      </section>
    </>
  );

  const renderReports = () => (
    <>
      <section className="stats-grid">
        <StatCard label="Routers in Summary" value={reportsSummary?.router_count || 0} accent="green" helper="Reported nodes" />
        <StatCard label="Devices in Summary" value={reportsSummary?.device_count || 0} accent="green" helper="Observed clients" />
        <StatCard label="Alerts in Summary" value={reportsSummary?.alert_count || 0} accent="red" helper="Recent security events" />
        <StatCard label="Report Timestamp" value={reportsSummary?.timestamp ? new Date(reportsSummary.timestamp).toLocaleTimeString() : "-"} accent="amber" helper="Generated by backend" />
      </section>
      <section className="content-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Daily Summary</p>
              <h2>Executive report</h2>
            </div>
            <button onClick={downloadPdf}>Download PDF</button>
          </div>
          <div className="metric-list">
            <div className="metric-row"><span>Daily</span><strong>{reportsSummary?.daily_summary || "-"}</strong></div>
            <div className="metric-row"><span>Weekly</span><strong>{reportsSummary?.weekly_summary || "-"}</strong></div>
            <div className="metric-row"><span>Primary Router</span><strong>{selectedRouter?.host || "-"}</strong></div>
            <div className="metric-row"><span>Top Talker</span><strong>{selectedTopTalkers[0]?.ip_address || selectedTopTalkers[0]?.subject_id || "-"}</strong></div>
          </div>
        </section>
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Inventory Counts</p>
              <h2>Monitored MikroTik APIs</h2>
            </div>
          </div>
          <div className="metric-list">
            {selectedSectionCounts.map(([name, count]) => (
              <div key={name} className="metric-row">
                <span>{name}</span>
                <strong>{count}</strong>
              </div>
            ))}
          </div>
        </section>
      </section>
    </>
  );

  const renderLogs = () => (
    <>
      <section className="content-grid">
        <LogsPanel logs={selectedLogs} />
        <RawSectionTable title="Router Log Feed" items={selectedSections.logs || selectedSnapshot?.logs || []} preferredColumns={["time", "topics", "message", "source"]} />
      </section>
      <section className="content-grid">
        <RawSectionTable title="DNS Static" items={selectedSections.dns_static || []} preferredColumns={["name", "address", "ttl", "disabled"]} />
        <RawSectionTable title="DNS Settings" items={selectedSections.dns_settings || []} preferredColumns={["servers", "allow-remote-requests", "cache-size"]} />
      </section>
    </>
  );

  const renderSetup = () => (
    <>
      <section className="content-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Router Fleet</p>
              <h2>Configured targets</h2>
            </div>
          </div>
          <div className="fleet-list">
            {routers.map((router) => {
              const live = metrics.snapshotMap[router.name];
              return (
                <article key={router.id} className="fleet-row">
                  <div>
                    <strong>{router.name}</strong>
                    <p>{router.host}:{router.port}</p>
                  </div>
                  <div className="fleet-meta">
                    <span className={`pill ${router.enabled ? "ok" : "neutral"}`}>{router.enabled ? "enabled" : "disabled"}</span>
                    <small>{live ? `${live.summary?.active_devices || 0} devices` : "No snapshot"}</small>
                  </div>
                </article>
              );
            })}
          </div>
          {user?.role === "admin" ? <RouterForm onSubmit={handleAddRouter} busy={loading} /> : null}
        </section>
        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Section Explorer</p>
              <h2>All MikroTik API categories</h2>
            </div>
          </div>
          <div className="section-browser">
            {selectedSectionCounts.map(([name, count]) => (
              <button key={name} className={selectedSection === name ? "section-pill active" : "section-pill"} onClick={() => setSelectedSection(name)}>
                {name} <strong>{count}</strong>
              </button>
            ))}
          </div>
          <RawSectionTable title={selectedSection} items={selectedSections[selectedSection] || []} />
        </section>
      </section>
      <ScannerPanel
        results={scanResults}
        busy={scanBusy}
        onPingSweep={(network) => runScanner(() => api.pingSweep(token, { network_cidr: network }))}
        onPortScan={(host, ports) =>
          runScanner(() =>
            api.portScan(token, {
              host,
              ports: ports.split(",").map((item) => Number(item.trim())).filter(Boolean)
            })
          )
        }
        onDns={(target) => runScanner(() => api.dnsLookup(token, { target }))}
        onWhois={(target) => runScanner(() => api.whoisLookup(token, { target }))}
        onIntel={(target) => runScanner(() => api.intelLookup(token, { target }))}
        onExternal={(ports) => runScanner(() => api.externalCheck(token, ports))}
        onSpeedtest={runSpeedtest}
      />
    </>
  );

  const menuContent = {
    Home: renderHome(),
    Devices: renderDevices(),
    Sensors: renderSensors(),
    Alarms: renderAlarms(),
    Maps: renderMaps(),
    Reports: renderReports(),
    Logs: renderLogs(),
    Setup: renderSetup()
  };

  return (
    <div className="noc-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <div className="wordmark-block">
            <strong className="wordmark-primary">GREENTECH</strong>
            <span className="wordmark-secondary">GNMS | Network Monitoring System</span>
          </div>
        </div>
        <nav className="topbar-nav">
          {navItems.map((item) => (
            <button key={item} className={activeMenu === item ? "nav-link active" : "nav-link"} onClick={() => setActiveMenu(item)}>
              {item}
            </button>
          ))}
        </nav>
        <div className="topbar-stats">
          <span className="counter critical">{metrics.alertCounts.critical}</span>
          <span className="counter down">{metrics.alertCounts.high}</span>
          <span className="counter warning">{metrics.alertCounts.medium}</span>
          <span className="counter ok">{metrics.sensorStatus.up}</span>
          <button className="power-button" onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}>
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <button
            className="power-button"
            onClick={() => {
              localStorage.removeItem("nsm_token");
              setToken("");
              setUser(null);
              setDashboard(null);
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      <section className="welcome-strip">
        <div>
          <p className="eyebrow">{activeMenu}</p>
          <h1>GNMS provides operational visibility for MikroTik RouterOS with detailed API inventory and live monitoring.</h1>
        </div>
        <div className="welcome-meta">
          <div>
            <span>Last refresh</span>
            <strong>{dashboard?.timestamp ? new Date(dashboard.timestamp).toLocaleTimeString() : "-"}</strong>
          </div>
          <div>
            <span>Selected router</span>
            <strong>{selectedRouter?.host || "No router"}</strong>
          </div>
          <div>
            <span>Monitored APIs</span>
            <strong>{selectedSectionCounts.length}</strong>
          </div>
        </div>
      </section>

      <section className="toolbar-strip">
        <RouterSelector routers={routers} selectedRouterId={selectedRouterId} onChange={setSelectedRouterId} />
        <div className="toolbar-info">
          <div><span>Identity</span><strong>{selectedSnapshot?.summary?.identity || "-"}</strong></div>
          <div><span>CPU</span><strong>{selectedResource["cpu-load"] || 0}%</strong></div>
          <div><span>Active Devices</span><strong>{selectedSnapshot?.summary?.active_devices || 0}</strong></div>
          <div><span>Connections</span><strong>{selectedSnapshot?.summary?.connections || 0}</strong></div>
        </div>
      </section>

      {menuContent[activeMenu]}

      <footer className="app-footer">Copyright Greentech | 2026</footer>
    </div>
  );
}
