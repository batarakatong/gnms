from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from jose import JWTError, jwt
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.deps import get_current_user, require_admin
from app.db.session import get_db
from app.models.entities import AlertRecord, Device, DeviceHistory, RouterLogEntry, TrafficSample
from app.schemas.monitoring import AlertRead, DeviceCreate, DeviceRead, DeviceUpdate, RouterLogRead, TrafficSampleRead
from app.services.monitor import orchestrator
from app.services.realtime import ws_manager


settings = get_settings()
router = APIRouter(prefix="/monitoring", tags=["monitoring"])


@router.get("/dashboard")
async def dashboard(_: object = Depends(get_current_user)) -> dict:
    return await orchestrator.get_combined_dashboard()


@router.get("/routers/{router_id}/snapshot")
async def router_snapshot(router_id: int, _: object = Depends(get_current_user)) -> dict:
    return orchestrator.snapshots.get(router_id, {"timestamp": datetime.utcnow().isoformat(), "summary": {}, "devices": [], "traffic": [], "alerts": [], "logs": []})


@router.get("/routers/{router_id}/sections")
async def router_sections(router_id: int, _: object = Depends(get_current_user)) -> dict:
    snapshot = orchestrator.snapshots.get(router_id)
    if not snapshot:
        return {"router_id": router_id, "sections": {}, "section_counts": {}}
    return {
        "router_id": router_id,
        "section_counts": snapshot.get("section_counts", {}),
        "sections": snapshot.get("raw_sections", {}),
        "interfaces": snapshot.get("interfaces", []),
        "dhcp_leases": snapshot.get("dhcp_leases", []),
        "arp": snapshot.get("arp", []),
        "hotspot_users": snapshot.get("hotspot_users", []),
        "wifi_clients": snapshot.get("wifi_clients", []),
    }


@router.get("/routers/{router_id}/sections/{section_name}")
async def router_section_detail(router_id: int, section_name: str, _: object = Depends(get_current_user)) -> dict:
    snapshot = orchestrator.snapshots.get(router_id, {})
    sections = snapshot.get("raw_sections", {})
    return {
        "router_id": router_id,
        "section": section_name,
        "count": len(sections.get(section_name, [])),
        "items": sections.get(section_name, []),
    }


@router.get("/devices", response_model=list[DeviceRead])
async def devices(
    router_id: int | None = Query(default=None),
    _: object = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[Device]:
    query = select(Device).order_by(desc(Device.last_seen))
    if router_id:
        query = query.where(Device.router_id == router_id)
    result = await db.execute(query.limit(300))
    return list(result.scalars().all())


@router.post("/devices", response_model=DeviceRead)
async def create_device(
    payload: DeviceCreate,
    _: object = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Device:
    record = Device(
        router_id=payload.router_id,
        ip_address=payload.ip_address,
        mac_address=payload.mac_address,
        hostname=payload.hostname,
        vendor=payload.vendor,
        is_known=payload.is_known,
        details=payload.details,
    )
    db.add(record)
    await db.flush()
    db.add(
        DeviceHistory(
            device_id=record.id,
            ip_address=payload.ip_address,
            status="manual_create",
            details=payload.details,
        )
    )
    await db.commit()
    await db.refresh(record)
    return record


@router.put("/devices/{device_id}", response_model=DeviceRead)
async def update_device(
    device_id: int,
    payload: DeviceUpdate,
    _: object = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Device:
    record = await db.get(Device, device_id)
    if not record:
        raise HTTPException(status_code=404, detail="Device not found")
    previous_ip = record.ip_address
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(record, key, value)
    db.add(
        DeviceHistory(
            device_id=record.id,
            ip_address=record.ip_address,
            status="manual_update",
            details={"previous_ip": previous_ip, "changes": payload.model_dump(exclude_unset=True)},
        )
    )
    await db.commit()
    await db.refresh(record)
    return record


@router.delete("/devices/{device_id}")
async def delete_device(
    device_id: int,
    _: object = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    record = await db.get(Device, device_id)
    if not record:
        return {"deleted": False}
    await db.delete(record)
    await db.commit()
    return {"deleted": True}


@router.get("/alerts", response_model=list[AlertRead])
async def alerts(
    router_id: int | None = Query(default=None),
    resolved: bool | None = Query(default=None),
    _: object = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[AlertRecord]:
    query = select(AlertRecord).order_by(desc(AlertRecord.created_at))
    if router_id:
        query = query.where(AlertRecord.router_id == router_id)
    if resolved is not None:
        query = query.where(AlertRecord.resolved == resolved)
    result = await db.execute(query.limit(300))
    return list(result.scalars().all())


@router.get("/traffic", response_model=list[TrafficSampleRead])
async def traffic(
    router_id: int | None = Query(default=None),
    subject_type: str | None = Query(default=None),
    _: object = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TrafficSample]:
    query = select(TrafficSample).order_by(desc(TrafficSample.sampled_at))
    if router_id:
        query = query.where(TrafficSample.router_id == router_id)
    if subject_type:
        query = query.where(TrafficSample.subject_type == subject_type)
    result = await db.execute(query.limit(300))
    return list(result.scalars().all())


@router.get("/logs", response_model=list[RouterLogRead])
async def logs(
    router_id: int | None = Query(default=None),
    q: str | None = Query(default=None),
    _: object = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[RouterLogEntry]:
    query = select(RouterLogEntry).order_by(desc(RouterLogEntry.created_at))
    if router_id:
        query = query.where(RouterLogEntry.router_id == router_id)
    if q:
        query = query.where(RouterLogEntry.message.ilike(f"%{q}%"))
    result = await db.execute(query.limit(300))
    return list(result.scalars().all())


@router.websocket("/ws/dashboard")
async def dashboard_ws(websocket: WebSocket):
    token = websocket.query_params.get("token")
    try:
        jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError:
        await websocket.close(code=1008)
        return
    await ws_manager.connect("dashboard", websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect("dashboard", websocket)
