from __future__ import annotations

import asyncio
from collections import defaultdict
from contextlib import suppress
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import desc, select

from app.db.session import AsyncSessionLocal
from app.models.entities import AlertRecord, AlertSeverity, Device, DeviceHistory, RouterCredential, RouterLogEntry, TrafficSample
from app.services.detection import RouterRuntimeState, ThreatDetector
from app.services.mikrotik import MikroTikClient
from app.services.notifications.dispatcher import notification_dispatcher
from app.services.realtime import ws_manager
from app.services.scanner import network_scanner
from app.utils.net import safe_float


class MonitoringOrchestrator:
    def __init__(self) -> None:
        self.task: asyncio.Task | None = None
        self.running = False
        self.detector = ThreatDetector()
        self.router_states: dict[int, RouterRuntimeState] = defaultdict(RouterRuntimeState)
        self.last_polled: dict[int, datetime] = {}
        self.snapshots: dict[int, dict[str, Any]] = {}

    async def start(self) -> None:
        if self.running:
            return
        self.running = True
        self.task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        self.running = False
        if self.task:
            self.task.cancel()
            with suppress(asyncio.CancelledError):
                await self.task

    async def _run(self) -> None:
        while self.running:
            try:
                await self._tick()
            except Exception:
                pass
            await asyncio.sleep(1)

    async def _tick(self) -> None:
        async with AsyncSessionLocal() as session:
            result = await session.execute(select(RouterCredential).where(RouterCredential.enabled.is_(True)))
            routers = result.scalars().all()
        await asyncio.gather(*(self._poll_router(router.id) for router in routers if self._due(router)))

    def _due(self, router: RouterCredential) -> bool:
        last = self.last_polled.get(router.id)
        return not last or datetime.utcnow() - last >= timedelta(seconds=router.poll_interval_seconds)

    async def _poll_router(self, router_id: int) -> None:
        async with AsyncSessionLocal() as session:
            router = await session.get(RouterCredential, router_id)
            if not router or not router.enabled:
                return

            client = MikroTikClient(router)
            raw_snapshot = await client.fetch_snapshot()
            snapshot = await self._normalize_snapshot(raw_snapshot)
            snapshot["router"] = {"id": router.id, "name": router.name, "host": router.host}

            devices = await self._upsert_devices(session, router, snapshot)
            snapshot["devices"] = devices
            alerts = self.detector.analyze(self.router_states[router.id], snapshot)
            persisted_alerts = await self._persist_alerts(session, router, alerts, client)
            logs = await self._persist_logs(session, router, snapshot.get("logs", []))
            await self._persist_traffic(session, router, snapshot)
            await session.commit()

            dashboard = await self._build_dashboard(session, router, snapshot, devices, persisted_alerts, logs)
            self.snapshots[router.id] = dashboard
            self.last_polled[router.id] = datetime.utcnow()

        await ws_manager.broadcast("dashboard", {"type": "snapshot", "payload": dashboard})
        await ws_manager.broadcast(f"router:{router_id}", {"type": "snapshot", "payload": dashboard})

    async def _normalize_snapshot(self, snapshot: dict[str, Any]) -> dict[str, Any]:
        arp_by_ip = {entry.get("address"): entry for entry in snapshot.get("arp", []) if entry.get("address")}
        dhcp_by_mac = {entry.get("mac-address"): entry for entry in snapshot.get("dhcp_leases", []) if entry.get("mac-address")}
        hotspot_by_ip = {entry.get("address"): entry for entry in snapshot.get("hotspot_users", []) if entry.get("address")}
        wifi_by_mac = {entry.get("mac-address"): entry for entry in snapshot.get("wifi_clients", []) if entry.get("mac-address")}

        devices: dict[str, dict[str, Any]] = {}
        for ip_address, arp in arp_by_ip.items():
            mac = arp.get("mac-address")
            if not mac:
                continue
            lease = dhcp_by_mac.get(mac, {})
            hotspot = hotspot_by_ip.get(ip_address, {})
            wifi = wifi_by_mac.get(mac, {})
            devices[mac] = {
                "ip_address": ip_address,
                "mac_address": mac,
                "hostname": lease.get("host-name") or hotspot.get("user") or wifi.get("ssid"),
                "metadata": {"arp": arp, "dhcp": lease, "hotspot": hotspot, "wifi": wifi},
            }

        device_traffic: dict[str, dict[str, Any]] = {}
        for connection in snapshot.get("connections", []):
            src_ip = connection.get("src-address", "").split(":")[0]
            dst_ip = connection.get("dst-address", "").split(":")[0]
            bytes_total = safe_float(connection.get("orig-bytes")) + safe_float(connection.get("repl-bytes"))
            for ip_address in [src_ip, dst_ip]:
                arp = arp_by_ip.get(ip_address)
                if not arp:
                    continue
                mac = arp.get("mac-address")
                if not mac:
                    continue
                current = device_traffic.setdefault(
                    mac,
                    {
                        "subject_type": "device",
                        "subject_id": mac,
                        "ip_address": ip_address,
                        "device_mac": mac,
                        "rx_bps": 0.0,
                        "tx_bps": 0.0,
                        "total_bytes": 0.0,
                    },
                )
                current["total_bytes"] += bytes_total
                if ip_address == src_ip:
                    current["tx_bps"] += bytes_total
                else:
                    current["rx_bps"] += bytes_total

        return {**snapshot, "devices": list(devices.values()), "device_traffic": list(device_traffic.values())}

    async def _upsert_devices(self, session, router: RouterCredential, snapshot: dict[str, Any]) -> list[dict[str, Any]]:
        existing_result = await session.execute(select(Device).where(Device.router_id == router.id))
        existing = {device.mac_address: device for device in existing_result.scalars().all()}
        results: list[dict[str, Any]] = []

        for device_data in snapshot.get("devices", []):
            vendor = None
            mac = device_data["mac_address"]
            if mac not in existing:
                vendor_result = await network_scanner.vendor_lookup(mac)
                vendor = vendor_result.get("vendor")
                record = Device(
                    router_id=router.id,
                    mac_address=mac,
                    ip_address=device_data.get("ip_address"),
                    hostname=device_data.get("hostname"),
                    vendor=vendor,
                    details=device_data.get("metadata"),
                )
                session.add(record)
                await session.flush()
                session.add(DeviceHistory(device_id=record.id, ip_address=device_data.get("ip_address"), status="first_seen", details=device_data.get("metadata")))
                existing[mac] = record
            else:
                record = existing[mac]
                changed = record.ip_address != device_data.get("ip_address")
                record.ip_address = device_data.get("ip_address")
                record.hostname = device_data.get("hostname")
                record.last_seen = datetime.utcnow()
                record.details = device_data.get("metadata")
                if changed:
                    session.add(DeviceHistory(device_id=record.id, ip_address=device_data.get("ip_address"), status="ip_changed", details=device_data.get("metadata")))

            current = existing[mac]
            results.append(
                {
                    "id": current.id,
                    "ip_address": device_data.get("ip_address"),
                    "mac_address": mac,
                    "hostname": device_data.get("hostname"),
                    "vendor": vendor or current.vendor,
                    "is_known": current.is_known,
                    "last_seen": current.last_seen.isoformat() if current.last_seen else datetime.utcnow().isoformat(),
                }
            )
        return results

    async def _persist_traffic(self, session, router: RouterCredential, snapshot: dict[str, Any]) -> None:
        for device in snapshot.get("device_traffic", []):
            session.add(TrafficSample(router_id=router.id, subject_type="device", subject_id=device["subject_id"], rx_bps=device["rx_bps"], tx_bps=device["tx_bps"], total_bytes=device["total_bytes"], payload=device))
        for interface in snapshot.get("processed_traffic", []):
            session.add(TrafficSample(router_id=router.id, subject_type="interface", subject_id=interface["name"], rx_bps=interface["rx_bps"], tx_bps=interface["tx_bps"], total_bytes=interface["rx_bps"] + interface["tx_bps"], payload=interface))

    async def _persist_logs(self, session, router: RouterCredential, logs: list[dict[str, Any]]) -> list[dict[str, Any]]:
        stored: list[dict[str, Any]] = []
        for entry in logs[-50:]:
            message = entry.get("message") or ""
            if not message:
                continue
            record = RouterLogEntry(router_id=router.id, topic=entry.get("topics"), message=message, source=entry.get("source"), payload=entry)
            session.add(record)
            stored.append({"topic": record.topic, "message": message, "source": record.source, "created_at": datetime.utcnow().isoformat()})
        return stored[-20:]

    async def _persist_alerts(self, session, router: RouterCredential, alerts: list[dict[str, Any]], client: MikroTikClient) -> list[dict[str, Any]]:
        persisted: list[dict[str, Any]] = []
        for alert in alerts:
            session.add(
                AlertRecord(
                    router_id=router.id,
                    severity=AlertSeverity(alert["severity"]),
                    category=alert["category"],
                    title=alert["title"],
                    description=alert["description"],
                    source_ip=alert.get("source_ip"),
                    destination_ip=alert.get("destination_ip"),
                    device_mac=alert.get("device_mac"),
                    details=alert.get("metadata"),
                )
            )
            persisted.append({"severity": alert["severity"], "category": alert["category"], "title": alert["title"], "description": alert["description"], "source_ip": alert.get("source_ip"), "created_at": datetime.utcnow().isoformat()})
            await notification_dispatcher.dispatch(alert)
            if router.auto_block_enabled and alert["severity"] in {"high", "critical"} and alert.get("source_ip"):
                with suppress(Exception):
                    await client.block_ip(alert["source_ip"])
        return persisted

    async def _build_dashboard(self, session, router: RouterCredential, snapshot: dict[str, Any], devices: list[dict[str, Any]], alerts: list[dict[str, Any]], logs: list[dict[str, Any]]) -> dict[str, Any]:
        top_talkers = sorted(snapshot.get("device_traffic", []), key=lambda item: item["total_bytes"], reverse=True)[:10]
        raw_sections = snapshot.get("raw_sections", {})
        section_counts = {key: len(value) for key, value in raw_sections.items()}
        system_identity = (raw_sections.get("system_identity") or [{}])[0]
        system_resource = (raw_sections.get("system_resource") or [{}])[0]
        system_health = raw_sections.get("system_health") or []
        summary = {
            "router_name": router.name,
            "identity": system_identity.get("name"),
            "active_ips": len({device["ip_address"] for device in devices if device.get("ip_address")}),
            "active_devices": len(devices),
            "connections": len(snapshot.get("connections", [])),
            "new_alerts": len(alerts),
            "top_talker": top_talkers[0]["subject_id"] if top_talkers else None,
            "cpu_load": system_resource.get("cpu-load"),
            "free_memory": system_resource.get("free-memory"),
            "uptime": system_resource.get("uptime"),
            "temperature_sources": len(system_health),
        }
        recent_traffic_result = await session.execute(select(TrafficSample).where(TrafficSample.router_id == router.id).order_by(desc(TrafficSample.sampled_at)).limit(30))
        recent_traffic = [{"subject_type": sample.subject_type, "subject_id": sample.subject_id, "rx_bps": sample.rx_bps, "tx_bps": sample.tx_bps, "sampled_at": sample.sampled_at.isoformat()} for sample in recent_traffic_result.scalars().all()]
        map_links = [{"source": router.name, "target": device["hostname"] or device["ip_address"] or device["mac_address"], "ip": device["ip_address"], "mac": device["mac_address"]} for device in devices]
        return {
            "timestamp": datetime.utcnow().isoformat(),
            "summary": summary,
            "devices": devices,
            "traffic": recent_traffic,
            "alerts": alerts,
            "logs": logs,
            "top_talkers": top_talkers,
            "connections": snapshot.get("connections", []),
            "interfaces": snapshot.get("processed_traffic", []),
            "dhcp_leases": snapshot.get("dhcp_leases", []),
            "arp": snapshot.get("arp", []),
            "hotspot_users": snapshot.get("hotspot_users", []),
            "wifi_clients": snapshot.get("wifi_clients", []),
            "raw_sections": raw_sections,
            "section_counts": section_counts,
            "network_map": {
                "nodes": [{"id": router.name, "type": "router"}] + [{"id": device["hostname"] or device["ip_address"] or device["mac_address"], "type": "device", "mac": device["mac_address"]} for device in devices],
                "links": map_links,
            },
        }

    async def get_combined_dashboard(self) -> dict[str, Any]:
        return {"timestamp": datetime.utcnow().isoformat(), "routers": list(self.snapshots.values())}


orchestrator = MonitoringOrchestrator()
