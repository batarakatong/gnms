from __future__ import annotations

import asyncio
import ipaddress
import platform
import socket
from typing import Any

import dns.resolver
import httpx
import speedtest

from app.core.config import get_settings
from app.services.threat_intel import threat_intel_service


settings = get_settings()


class NetworkScannerService:
    async def ping_sweep(self, network_cidr: str) -> list[dict[str, Any]]:
        network = ipaddress.ip_network(network_cidr, strict=False)
        semaphore = asyncio.Semaphore(64)
        results: list[dict[str, Any]] = []

        async def check(host: str) -> None:
            async with semaphore:
                reachable = await self._ping(host)
                results.append({"host": host, "reachable": reachable})

        await asyncio.gather(*(check(str(ip)) for ip in network.hosts()))
        return sorted(results, key=lambda item: item["host"])

    async def port_scan(self, host: str, ports: list[int]) -> list[dict[str, Any]]:
        ports = ports or [21, 22, 23, 53, 80, 443, 3389, 8291]
        semaphore = asyncio.Semaphore(128)
        results: list[dict[str, Any]] = []

        async def check(port: int) -> None:
            async with semaphore:
                try:
                    _, writer = await asyncio.wait_for(
                        asyncio.open_connection(host, port),
                        timeout=settings.default_scan_timeout_seconds,
                    )
                    writer.close()
                    await writer.wait_closed()
                    results.append({"port": port, "status": "open"})
                except Exception:
                    results.append({"port": port, "status": "closed"})

        await asyncio.gather(*(check(port) for port in ports))
        return sorted(results, key=lambda item: item["port"])

    async def dns_lookup(self, target: str) -> dict[str, Any]:
        records: dict[str, Any] = {"target": target, "a": [], "mx": [], "txt": [], "reverse_dns": []}
        resolver = dns.resolver.Resolver()
        for rtype in ["A", "MX", "TXT"]:
            try:
                answers = await asyncio.to_thread(resolver.resolve, target, rtype)
                records[rtype.lower()] = [str(answer) for answer in answers]
            except Exception:
                records[rtype.lower()] = []
        try:
            host, aliases, _ = await asyncio.to_thread(socket.gethostbyaddr, target)
            records["reverse_dns"] = [host, *aliases]
        except Exception:
            records["reverse_dns"] = []
        return records

    async def external_ip_and_ports(self, ports: list[int]) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(settings.external_ip_check_url)
            response.raise_for_status()
            ip_address = response.json()["ip"]
        scan = await self.port_scan(ip_address, ports)
        return {"ip": ip_address, "open_ports": [item for item in scan if item["status"] == "open"]}

    async def vendor_lookup(self, mac_address: str) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=10.0) as client:
            try:
                response = await client.get(f"https://api.macvendors.com/{mac_address}")
                response.raise_for_status()
                return {"mac_address": mac_address, "vendor": response.text}
            except Exception as exc:
                return {"mac_address": mac_address, "error": str(exc)}

    async def wifi_scan(self, router_snapshot: dict[str, Any]) -> list[dict[str, Any]]:
        return router_snapshot.get("wifi_clients", [])

    async def whois_lookup(self, target: str) -> dict[str, Any]:
        intel = await threat_intel_service.lookup_ip(target)
        return intel["whois"]

    async def intel_lookup(self, target: str) -> dict[str, Any]:
        return await threat_intel_service.lookup_ip(target)

    async def speedtest(self) -> dict[str, Any]:
        def _run():
            runner = speedtest.Speedtest(secure=True)
            runner.get_best_server()
            download_bps = runner.download()
            upload_bps = runner.upload(pre_allocate=False)
            server = dict(runner.results.server or {})
            return {
                "server": server,
                "download_bps": download_bps,
                "upload_bps": upload_bps,
                "download_mbps": download_bps / 1_000_000,
                "upload_mbps": upload_bps / 1_000_000,
                "ping_ms": runner.results.ping,
            }

        return await asyncio.to_thread(_run)

    async def _ping(self, host: str) -> bool:
        if platform.system().lower() == "windows":
            command = ["ping", "-n", "1", "-w", "1000", host]
        else:
            command = ["ping", "-c", "1", "-W", "1", host]
        process = await asyncio.create_subprocess_exec(
            *command,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        return (await process.wait()) == 0


network_scanner = NetworkScannerService()
