from __future__ import annotations

import asyncio
from base64 import b64encode
from typing import Any

import httpx
import routeros_api

from app.core.security import decrypt_secret
from app.models.entities import RouterCredential
from app.utils.net import safe_float, safe_int


class MikroTikClient:
    SECTION_PATHS: dict[str, tuple[str, bool]] = {
        "system_identity": ("/system/identity", False),
        "system_resource": ("/system/resource", False),
        "system_health": ("/system/health", True),
        "system_clock": ("/system/clock", False),
        "packages": ("/system/package", True),
        "users": ("/user", True),
        "services": ("/ip/service", False),
        "dns_settings": ("/ip/dns", False),
        "dns_static": ("/ip/dns/static", True),
        "neighbors": ("/ip/neighbor", True),
        "addresses": ("/ip/address", False),
        "pools": ("/ip/pool", True),
        "dhcp_servers": ("/ip/dhcp-server", True),
        "dhcp_networks": ("/ip/dhcp-server/network", True),
        "routes": ("/ip/route", False),
        "nat_rules": ("/ip/firewall/nat", True),
        "filter_rules": ("/ip/firewall/filter", True),
        "mangle_rules": ("/ip/firewall/mangle", True),
        "raw_rules": ("/ip/firewall/raw", True),
        "address_lists": ("/ip/firewall/address-list", True),
        "bridge_ports": ("/interface/bridge/port", True),
        "interface_list_members": ("/interface/list/member", True),
        "ethernet": ("/interface/ethernet", True),
        "bridge_hosts": ("/interface/bridge/host", True),
        "wireless_interfaces": ("/interface/wireless", True),
        "queue_simple": ("/queue/simple", True),
        "queue_tree": ("/queue/tree", True),
        "ppp_active": ("/ppp/active", True),
        "wireguard_peers": ("/interface/wireguard/peers", True),
        "wireguard_interfaces": ("/interface/wireguard", True),
        "hotspot_profiles": ("/ip/hotspot/profile", True),
        "hotspot_hosts": ("/ip/hotspot/host", True),
        "ipsec_peers": ("/ip/ipsec/peer", True),
        "capsman_registrations": ("/caps-man/registration-table", True),
    }

    def __init__(self, router: RouterCredential) -> None:
        self.router = router

    async def fetch_snapshot(self) -> dict[str, Any]:
        if self.router.use_rest:
            return await self._fetch_via_rest()
        return await asyncio.to_thread(self._fetch_via_api)

    async def block_ip(self, ip_address: str) -> None:
        if self.router.use_rest:
            await self._rest_post(
                "/ip/firewall/address-list",
                {"list": "auto-block", "address": ip_address, "comment": "Blocked by NSM"},
            )
            return
        await asyncio.to_thread(self._block_ip_via_api, ip_address)

    def _fetch_via_api(self) -> dict[str, Any]:
        password = decrypt_secret(self.router.encrypted_password)
        pool = routeros_api.RouterOsApiPool(
            host=self.router.host,
            username=self.router.username,
            password=password,
            port=self.router.port,
            plaintext_login=not self.router.use_ssl,
            use_ssl=self.router.use_ssl,
            ssl_verify=self.router.verify_ssl,
        )
        api = pool.get_api()
        try:
            snapshot = {
                "connections": self._api_optional_list(api, "/ip/firewall/connection"),
                "dhcp_leases": self._api_optional_list(api, "/ip/dhcp-server/lease"),
                "arp": self._api_optional_list(api, "/ip/arp"),
                "interfaces": self._api_optional_list(api, "/interface"),
                "interface_traffic": self._api_optional_list(api, "/interface/monitor-traffic", {"once": ""}),
                "logs": self._api_optional_list(api, "/log"),
                "hotspot_users": self._api_optional_list(api, "/ip/hotspot/active") if self.router.hotspot_enabled else [],
                "wifi_clients": self._api_optional_list(api, "/interface/wireless/registration-table") if self.router.wifi_enabled else [],
            }
            snapshot["raw_sections"] = self._fetch_api_sections(api)
            snapshot["processed_traffic"] = self._normalize_interface_traffic(snapshot["interface_traffic"])
            return snapshot
        finally:
            pool.disconnect()

    def _block_ip_via_api(self, ip_address: str) -> None:
        password = decrypt_secret(self.router.encrypted_password)
        pool = routeros_api.RouterOsApiPool(
            host=self.router.host,
            username=self.router.username,
            password=password,
            port=self.router.port,
            plaintext_login=not self.router.use_ssl,
            use_ssl=self.router.use_ssl,
            ssl_verify=self.router.verify_ssl,
        )
        api = pool.get_api()
        try:
            api.get_resource("/ip/firewall/address-list").add(
                list="auto-block",
                address=ip_address,
                comment="Blocked by NSM",
            )
        finally:
            pool.disconnect()

    def _api_list(self, api: routeros_api.RouterOsApi, path: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        resource = api.get_resource(path)
        return resource.get(**(params or {}))

    def _api_optional_list(self, api: routeros_api.RouterOsApi, path: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        try:
            return self._api_list(api, path, params)
        except Exception:
            return []

    def _fetch_api_sections(self, api: routeros_api.RouterOsApi) -> dict[str, list[dict[str, Any]]]:
        sections: dict[str, list[dict[str, Any]]] = {}
        for key, (path, optional) in self.SECTION_PATHS.items():
            if optional:
                sections[key] = self._api_optional_list(api, path)
            else:
                sections[key] = self._api_list(api, path)
        return sections

    async def _fetch_via_rest(self) -> dict[str, Any]:
        snapshot = {
            "connections": await self._rest_get("/ip/firewall/connection"),
            "dhcp_leases": await self._rest_get("/ip/dhcp-server/lease"),
            "arp": await self._rest_get("/ip/arp"),
            "interfaces": await self._rest_get("/interface"),
            "logs": await self._rest_get("/log"),
            "hotspot_users": await self._rest_get("/ip/hotspot/active") if self.router.hotspot_enabled else [],
            "wifi_clients": await self._rest_get("/interface/wireless/registration-table") if self.router.wifi_enabled else [],
        }
        sections: dict[str, list[dict[str, Any]]] = {}
        for key, (path, optional) in self.SECTION_PATHS.items():
            if optional:
                sections[key] = await self._rest_optional_get(path)
            else:
                sections[key] = await self._rest_get(path)
        snapshot["raw_sections"] = sections
        snapshot["interface_traffic"] = await self._rest_get("/interface", query={"stats": "true"})
        snapshot["processed_traffic"] = self._normalize_interface_traffic(snapshot["interface_traffic"])
        return snapshot

    async def _rest_get(self, path: str, query: dict[str, str] | None = None) -> list[dict[str, Any]]:
        scheme = "https" if self.router.use_ssl else "http"
        password = decrypt_secret(self.router.encrypted_password)
        url = f"{scheme}://{self.router.host}:{self.router.port}/rest{path}"
        headers = {
            "Authorization": "Basic " + b64encode(f"{self.router.username}:{password}".encode()).decode(),
        }
        async with httpx.AsyncClient(verify=self.router.verify_ssl, timeout=10.0) as client:
            response = await client.get(url, params=query, headers=headers)
            response.raise_for_status()
            payload = response.json()
            return payload if isinstance(payload, list) else [payload]

    async def _rest_post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        scheme = "https" if self.router.use_ssl else "http"
        password = decrypt_secret(self.router.encrypted_password)
        url = f"{scheme}://{self.router.host}:{self.router.port}/rest{path}"
        headers = {
            "Authorization": "Basic " + b64encode(f"{self.router.username}:{password}".encode()).decode(),
        }
        async with httpx.AsyncClient(verify=self.router.verify_ssl, timeout=10.0) as client:
            response = await client.put(url, json=payload, headers=headers)
            response.raise_for_status()
            return response.json()

    async def _rest_optional_get(self, path: str, query: dict[str, str] | None = None) -> list[dict[str, Any]]:
        try:
            return await self._rest_get(path, query)
        except Exception:
            return []

    def _normalize_interface_traffic(self, records: list[dict[str, Any]]) -> list[dict[str, Any]]:
        normalized: list[dict[str, Any]] = []
        for record in records:
            name = record.get("name") or record.get("interface")
            if not name:
                continue
            normalized.append(
                {
                    "name": name,
                    "rx_bps": safe_float(record.get("rx-bits-per-second") or record.get("rx-byte") or record.get("rx-byte-per-second")),
                    "tx_bps": safe_float(record.get("tx-bits-per-second") or record.get("tx-byte") or record.get("tx-byte-per-second")),
                    "rx_packets": safe_int(record.get("rx-packet")),
                    "tx_packets": safe_int(record.get("tx-packet")),
                    "disabled": record.get("disabled") == "true",
                    "running": record.get("running") == "true",
                }
            )
        return normalized
