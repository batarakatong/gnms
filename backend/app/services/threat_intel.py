from __future__ import annotations

import asyncio
import ipaddress
import socket
from typing import Any

import httpx
import whois

from app.core.config import get_settings


settings = get_settings()


class ThreatIntelService:
    async def lookup_ip(self, target: str) -> dict[str, Any]:
        geoip, reputation, whois_data, reverse_dns = await self._gather(target)
        return {
            "reputation": reputation,
            "geoip": geoip,
            "whois": whois_data,
            "reverse_dns": reverse_dns,
        }

    async def _gather(self, target: str):
        async with httpx.AsyncClient(timeout=10.0) as client:
            geoip = await self._geoip_lookup(client, target)
            reputation = await self._reputation_lookup(client, target)
            whois_data = await self._whois_lookup(target)
            reverse_dns = await self._reverse_dns(target)
            return geoip, reputation, whois_data, reverse_dns

    async def _geoip_lookup(self, client: httpx.AsyncClient, target: str) -> dict[str, Any]:
        try:
            response = await client.get(f"{settings.geoip_url}/{target}")
            response.raise_for_status()
            return response.json()
        except Exception as exc:
            return {"error": str(exc)}

    async def _reputation_lookup(self, client: httpx.AsyncClient, target: str) -> dict[str, Any]:
        results: dict[str, Any] = {}
        if settings.abuseipdb_api_key:
            try:
                abuse = await client.get(
                    "https://api.abuseipdb.com/api/v2/check",
                    params={"ipAddress": target, "maxAgeInDays": 90},
                    headers={"Key": settings.abuseipdb_api_key, "Accept": "application/json"},
                )
                abuse.raise_for_status()
                results["abuseipdb"] = abuse.json().get("data", {})
            except Exception as exc:
                results["abuseipdb"] = {"error": str(exc)}

        if settings.virustotal_api_key:
            try:
                vt = await client.get(
                    f"https://www.virustotal.com/api/v3/ip_addresses/{target}",
                    headers={"x-apikey": settings.virustotal_api_key},
                )
                vt.raise_for_status()
                results["virustotal"] = vt.json().get("data", {})
            except Exception as exc:
                results["virustotal"] = {"error": str(exc)}
        return results

    async def _whois_lookup(self, target: str) -> dict[str, Any]:
        try:
            ipaddress.ip_address(target)
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(f"https://rdap.org/ip/{target}")
                response.raise_for_status()
                return response.json()
        except ValueError:
            pass
        except Exception as exc:
            return {"error": str(exc)}

        try:
            result = await asyncio.to_thread(whois.whois, target)
            return dict(result)
        except Exception as exc:
            return {"error": str(exc)}

    async def _reverse_dns(self, target: str) -> list[str]:
        try:
            host, aliases, _ = await asyncio.to_thread(socket.gethostbyaddr, target)
            return [host, *aliases]
        except Exception:
            return []


threat_intel_service = ThreatIntelService()
