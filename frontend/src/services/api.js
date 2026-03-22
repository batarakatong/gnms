const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";

function buildHeaders(token) {
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

async function request(path, options = {}, token) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...buildHeaders(token),
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Request failed with status ${response.status}`);
  }
  const type = response.headers.get("content-type") || "";
  if (type.includes("application/pdf")) {
    return response.blob();
  }
  return response.json();
}

export const api = {
  login: (payload) => request("/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  me: (token) => request("/auth/me", {}, token),
  dashboard: (token) => request("/monitoring/dashboard", {}, token),
  routerSnapshot: (token, routerId) => request(`/monitoring/routers/${routerId}/snapshot`, {}, token),
  routerSections: (token, routerId) => request(`/monitoring/routers/${routerId}/sections`, {}, token),
  devices: (token, routerId) => request(`/monitoring/devices${routerId ? `?router_id=${routerId}` : ""}`, {}, token),
  createDevice: (token, payload) => request("/monitoring/devices", { method: "POST", body: JSON.stringify(payload) }, token),
  updateDevice: (token, deviceId, payload) => request(`/monitoring/devices/${deviceId}`, { method: "PUT", body: JSON.stringify(payload) }, token),
  deleteDevice: (token, deviceId) => request(`/monitoring/devices/${deviceId}`, { method: "DELETE" }, token),
  routers: (token) => request("/routers", {}, token),
  createRouter: (token, payload) => request("/routers", { method: "POST", body: JSON.stringify(payload) }, token),
  pingSweep: (token, payload) => request("/scanner/ping-sweep", { method: "POST", body: JSON.stringify(payload) }, token),
  portScan: (token, payload) => request("/scanner/port-scan", { method: "POST", body: JSON.stringify(payload) }, token),
  dnsLookup: (token, payload) => request("/scanner/dns", { method: "POST", body: JSON.stringify(payload) }, token),
  whoisLookup: (token, payload) => request("/scanner/whois", { method: "POST", body: JSON.stringify(payload) }, token),
  intelLookup: (token, payload) => request("/scanner/intel", { method: "POST", body: JSON.stringify(payload) }, token),
  externalCheck: (token, ports) => request(`/scanner/external?ports=${encodeURIComponent(ports)}`, {}, token),
  speedtest: (token) => request("/scanner/speedtest", { method: "POST" }, token),
  summary: (token) => request("/reports/summary", {}, token),
  summaryPdf: (token) => request("/reports/summary.pdf", {}, token)
};

export function buildWebSocketUrl(token) {
  const origin = API_BASE.replace("/api", "").replace("http://", "ws://").replace("https://", "wss://");
  return `${origin}/api/monitoring/ws/dashboard?token=${encodeURIComponent(token)}`;
}
