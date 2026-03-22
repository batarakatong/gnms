from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, require_admin
from app.core.security import encrypt_secret
from app.db.session import get_db
from app.models.entities import RouterCredential
from app.schemas.router import RouterCredentialCreate, RouterCredentialRead, RouterCredentialUpdate


router = APIRouter(prefix="/routers", tags=["routers"])


@router.get("", response_model=list[RouterCredentialRead])
async def list_routers(_: object = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> list[RouterCredential]:
    result = await db.execute(select(RouterCredential).order_by(RouterCredential.name))
    return list(result.scalars().all())


@router.post("", response_model=RouterCredentialRead)
async def create_router(
    payload: RouterCredentialCreate,
    _: object = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> RouterCredential:
    record = RouterCredential(
        name=payload.name,
        host=payload.host,
        port=payload.port,
        username=payload.username,
        encrypted_password=encrypt_secret(payload.password),
        use_ssl=payload.use_ssl,
        use_rest=payload.use_rest,
        verify_ssl=payload.verify_ssl,
        enabled=payload.enabled,
        auto_block_enabled=payload.auto_block_enabled,
        hotspot_enabled=payload.hotspot_enabled,
        wifi_enabled=payload.wifi_enabled,
        poll_interval_seconds=payload.poll_interval_seconds,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return record


@router.put("/{router_id}", response_model=RouterCredentialRead)
async def update_router(
    router_id: int,
    payload: RouterCredentialUpdate,
    _: object = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> RouterCredential:
    record = await db.get(RouterCredential, router_id)
    if not record:
        raise HTTPException(status_code=404, detail="Router not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        if key == "password":
            setattr(record, "encrypted_password", encrypt_secret(value))
        else:
            setattr(record, key, value)
    await db.commit()
    await db.refresh(record)
    return record


@router.delete("/{router_id}")
async def delete_router(
    router_id: int,
    _: object = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    record = await db.get(RouterCredential, router_id)
    if not record:
        raise HTTPException(status_code=404, detail="Router not found")
    await db.delete(record)
    await db.commit()
    return {"deleted": True}
