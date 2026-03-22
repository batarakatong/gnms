from typing import Any

from pydantic import BaseModel, Field


class PingSweepRequest(BaseModel):
    network_cidr: str


class PortScanRequest(BaseModel):
    host: str
    ports: list[int] = Field(default_factory=list)


class DnsLookupRequest(BaseModel):
    target: str


class WhoisLookupRequest(BaseModel):
    target: str


class IntelLookupResponse(BaseModel):
    reputation: dict[str, Any]
    geoip: dict[str, Any]
    whois: dict[str, Any]
    reverse_dns: list[str]
