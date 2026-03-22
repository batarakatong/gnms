from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.entities import AlertRecord
from app.services.monitor import orchestrator
from app.services.reporting import reporting_service


router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/summary")
async def summary(_: object = Depends(get_current_user)) -> dict:
    dashboard = await orchestrator.get_combined_dashboard()
    routers = dashboard.get("routers", [])
    total_alerts = sum(len(router.get("alerts", [])) for router in routers)
    total_devices = sum(len(router.get("devices", [])) for router in routers)
    return {
        "timestamp": dashboard["timestamp"],
        "router_count": len(routers),
        "device_count": total_devices,
        "alert_count": total_alerts,
        "daily_summary": f"{total_alerts} alerts across {total_devices} observed devices.",
        "weekly_summary": f"Realtime summaries are based on the latest polling cycle for {len(routers)} routers.",
    }


@router.get("/summary.pdf")
async def summary_pdf(_: object = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> Response:
    dashboard = await orchestrator.get_combined_dashboard()
    summary = {
        "Routers": len(dashboard.get("routers", [])),
        "Generated": dashboard.get("timestamp"),
    }
    result = await db.execute(select(AlertRecord).order_by(desc(AlertRecord.created_at)).limit(50))
    alerts = [
        {
            "severity": alert.severity.value,
            "title": alert.title,
            "description": alert.description,
        }
        for alert in result.scalars().all()
    ]
    pdf = reporting_service.build_pdf("Network Security Summary", summary, alerts)
    return Response(content=pdf, media_type="application/pdf")
