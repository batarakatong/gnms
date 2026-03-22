from __future__ import annotations

from collections import Counter, defaultdict, deque
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any


@dataclass
class RouterRuntimeState:
    seen_macs: set[str] = field(default_factory=set)
    ip_to_mac: dict[str, str] = field(default_factory=dict)
    traffic_baseline: dict[str, deque[float]] = field(default_factory=lambda: defaultdict(lambda: deque(maxlen=12)))
    recent_log_signatures: deque[str] = field(default_factory=lambda: deque(maxlen=200))
    recent_login_attempts: dict[str, deque[datetime]] = field(default_factory=lambda: defaultdict(lambda: deque(maxlen=20)))


class ThreatDetector:
    def analyze(self, state: RouterRuntimeState, snapshot: dict[str, Any]) -> list[dict[str, Any]]:
        alerts: list[dict[str, Any]] = []
        alerts.extend(self._detect_unknown_devices(state, snapshot))
        alerts.extend(self._detect_ip_conflicts(state, snapshot))
        alerts.extend(self._detect_traffic_spikes(state, snapshot))
        alerts.extend(self._detect_port_scan(snapshot))
        alerts.extend(self._detect_bruteforce(state, snapshot))
        return alerts

    def _detect_unknown_devices(self, state: RouterRuntimeState, snapshot: dict[str, Any]) -> list[dict[str, Any]]:
        alerts: list[dict[str, Any]] = []
        for device in snapshot.get("devices", []):
            mac = device.get("mac_address")
            if not mac:
                continue
            if mac not in state.seen_macs:
                alerts.append(
                    {
                        "severity": "medium",
                        "category": "unknown-device",
                        "title": "New device detected",
                        "description": f"New MAC {mac} appeared on the network.",
                        "source_ip": device.get("ip_address"),
                        "device_mac": mac,
                        "metadata": device,
                    }
                )
                state.seen_macs.add(mac)
        return alerts

    def _detect_ip_conflicts(self, state: RouterRuntimeState, snapshot: dict[str, Any]) -> list[dict[str, Any]]:
        alerts: list[dict[str, Any]] = []
        for entry in snapshot.get("arp", []):
            ip_address = entry.get("address")
            mac = entry.get("mac-address")
            if not ip_address or not mac:
                continue
            previous = state.ip_to_mac.get(ip_address)
            if previous and previous != mac:
                alerts.append(
                    {
                        "severity": "high",
                        "category": "arp-spoofing",
                        "title": "IP/MAC mismatch detected",
                        "description": f"IP {ip_address} moved from {previous} to {mac}.",
                        "source_ip": ip_address,
                        "device_mac": mac,
                        "metadata": {"previous_mac": previous, "current_mac": mac},
                    }
                )
            state.ip_to_mac[ip_address] = mac
        return alerts

    def _detect_traffic_spikes(self, state: RouterRuntimeState, snapshot: dict[str, Any]) -> list[dict[str, Any]]:
        alerts: list[dict[str, Any]] = []
        for device in snapshot.get("device_traffic", []):
            identity = device["subject_id"]
            total_bps = device["rx_bps"] + device["tx_bps"]
            baseline = state.traffic_baseline[identity]
            avg = sum(baseline) / len(baseline) if baseline else 0
            if avg > 0 and total_bps > avg * 3 and total_bps > 2_000_000:
                alerts.append(
                    {
                        "severity": "medium",
                        "category": "traffic-spike",
                        "title": "Traffic spike detected",
                        "description": f"{identity} exceeded its baseline traffic pattern.",
                        "source_ip": device.get("ip_address"),
                        "device_mac": device.get("device_mac"),
                        "metadata": {"current_bps": total_bps, "baseline_bps": avg},
                    }
                )
            baseline.append(total_bps)
        return alerts

    def _detect_port_scan(self, snapshot: dict[str, Any]) -> list[dict[str, Any]]:
        by_source: dict[str, dict[str, set[str]]] = defaultdict(lambda: {"ports": set(), "targets": set()})
        alerts: list[dict[str, Any]] = []
        for connection in snapshot.get("connections", []):
            src = connection.get("src-address", "").split(":")[0]
            dst = connection.get("dst-address", "")
            if not src or not dst:
                continue
            if ":" in dst:
                dst_ip, dst_port = dst.rsplit(":", 1)
            else:
                dst_ip, dst_port = dst, "0"
            by_source[src]["ports"].add(dst_port)
            by_source[src]["targets"].add(dst_ip)
        for source, bucket in by_source.items():
            if len(bucket["ports"]) >= 15 or len(bucket["targets"]) >= 20:
                alerts.append(
                    {
                        "severity": "high",
                        "category": "port-scan",
                        "title": "Port scanning behavior detected",
                        "description": f"{source} is connecting to many ports or hosts in a short period.",
                        "source_ip": source,
                        "metadata": {
                            "unique_ports": len(bucket["ports"]),
                            "unique_targets": len(bucket["targets"]),
                        },
                    }
                )
        return alerts

    def _detect_bruteforce(self, state: RouterRuntimeState, snapshot: dict[str, Any]) -> list[dict[str, Any]]:
        alerts: list[dict[str, Any]] = []
        now = datetime.utcnow()
        for entry in snapshot.get("logs", []):
            message = (entry.get("message") or "").lower()
            signature = f"{entry.get('time')}|{message}"
            if signature in state.recent_log_signatures:
                continue
            state.recent_log_signatures.append(signature)
            if "login failure" not in message and "invalid user" not in message and "authentication failed" not in message:
                continue
            source = entry.get("source") or "unknown"
            attempts = state.recent_login_attempts[source]
            attempts.append(now)
            while attempts and now - attempts[0] > timedelta(minutes=5):
                attempts.popleft()
            if len(attempts) >= 5:
                alerts.append(
                    {
                        "severity": "critical",
                        "category": "bruteforce",
                        "title": "Brute-force login attempts detected",
                        "description": f"Multiple failed login attempts were recorded for {source}.",
                        "source_ip": source if source != "unknown" else None,
                        "metadata": {"attempt_count": len(attempts)},
                    }
                )

        suspicious_ports = Counter()
        for connection in snapshot.get("connections", []):
            dst = connection.get("dst-address", "")
            if ":" not in dst:
                continue
            dst_ip, dst_port = dst.rsplit(":", 1)
            if dst_port not in {"22", "23", "3389", "8291"}:
                continue
            src = connection.get("src-address", "").split(":")[0]
            suspicious_ports[(src, dst_port, dst_ip)] += 1

        for (src, dst_port, dst_ip), count in suspicious_ports.items():
            if count >= 8:
                alerts.append(
                    {
                        "severity": "high",
                        "category": "suspicious-port",
                        "title": "Repeated access to sensitive service",
                        "description": f"{src} attempted to reach {dst_ip}:{dst_port} repeatedly.",
                        "source_ip": src,
                        "destination_ip": dst_ip,
                        "metadata": {"port": dst_port, "attempts": count},
                    }
                )
        return alerts
