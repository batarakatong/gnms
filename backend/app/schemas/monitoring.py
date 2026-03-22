from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict

from app.models.entities import AlertSeverity


class AlertRead(BaseModel):
    id: int
    router_id: int
    severity: AlertSeverity
    category: str
    title: str
    description: str
    source_ip: str | None = None
    destination_ip: str | None = None
    device_mac: str | None = None
    resolved: bool
    details: dict[str, Any] | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DeviceRead(BaseModel):
    id: int
    router_id: int
    ip_address: str | None
    mac_address: str
    hostname: str | None
    vendor: str | None
    last_seen: datetime
    is_known: bool
    details: dict[str, Any] | None = None

    model_config = ConfigDict(from_attributes=True)


class DeviceCreate(BaseModel):
    router_id: int
    ip_address: str | None = None
    mac_address: str
    hostname: str | None = None
    vendor: str | None = None
    is_known: bool = False
    details: dict[str, Any] | None = None


class DeviceUpdate(BaseModel):
    ip_address: str | None = None
    mac_address: str | None = None
    hostname: str | None = None
    vendor: str | None = None
    is_known: bool | None = None
    details: dict[str, Any] | None = None


class TrafficSampleRead(BaseModel):
    id: int
    router_id: int
    subject_type: str
    subject_id: str
    rx_bps: float
    tx_bps: float
    total_bytes: float
    payload: dict[str, Any] | None = None
    sampled_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RouterLogRead(BaseModel):
    id: int
    router_id: int
    topic: str | None
    message: str
    source: str | None
    payload: dict[str, Any] | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DashboardSnapshot(BaseModel):
    timestamp: datetime
    summary: dict[str, Any]
    devices: list[dict[str, Any]]
    traffic: list[dict[str, Any]]
    alerts: list[dict[str, Any]]
    logs: list[dict[str, Any]]
    network_map: dict[str, Any]
