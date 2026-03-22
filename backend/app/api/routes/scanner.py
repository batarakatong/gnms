from fastapi import APIRouter, Depends, Request

from app.core.deps import get_current_user
from app.core.limiter import limiter
from app.schemas.tools import DnsLookupRequest, IntelLookupResponse, PingSweepRequest, PortScanRequest, WhoisLookupRequest
from app.services.scanner import network_scanner


router = APIRouter(prefix="/scanner", tags=["scanner"])


@router.post("/ping-sweep")
@limiter.limit("20/minute")
async def ping_sweep(request: Request, payload: PingSweepRequest, _: object = Depends(get_current_user)) -> dict:
    return {"results": await network_scanner.ping_sweep(payload.network_cidr)}


@router.post("/port-scan")
@limiter.limit("20/minute")
async def port_scan(request: Request, payload: PortScanRequest, _: object = Depends(get_current_user)) -> dict:
    return {"results": await network_scanner.port_scan(payload.host, payload.ports)}


@router.post("/dns")
@limiter.limit("30/minute")
async def dns_lookup(request: Request, payload: DnsLookupRequest, _: object = Depends(get_current_user)) -> dict:
    return await network_scanner.dns_lookup(payload.target)


@router.post("/whois")
@limiter.limit("30/minute")
async def whois_lookup(request: Request, payload: WhoisLookupRequest, _: object = Depends(get_current_user)) -> dict:
    return await network_scanner.whois_lookup(payload.target)


@router.post("/intel", response_model=IntelLookupResponse)
@limiter.limit("20/minute")
async def intel_lookup(request: Request, payload: WhoisLookupRequest, _: object = Depends(get_current_user)) -> IntelLookupResponse:
    return IntelLookupResponse(**(await network_scanner.intel_lookup(payload.target)))


@router.get("/external")
@limiter.limit("20/minute")
async def external(request: Request, ports: str = "", _: object = Depends(get_current_user)) -> dict:
    parsed_ports = [int(port.strip()) for port in ports.split(",") if port.strip()]
    return await network_scanner.external_ip_and_ports(parsed_ports)


@router.post("/speedtest")
@limiter.limit("5/minute")
async def speedtest_internet(request: Request, _: object = Depends(get_current_user)) -> dict:
    return await network_scanner.speedtest()
