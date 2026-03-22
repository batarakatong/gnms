from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class RouterCredentialCreate(BaseModel):
    name: str
    host: str
    port: int = 8728
    username: str
    password: str
    use_ssl: bool = False
    use_rest: bool = False
    verify_ssl: bool = True
    enabled: bool = True
    auto_block_enabled: bool = False
    hotspot_enabled: bool = False
    wifi_enabled: bool = False
    poll_interval_seconds: int = Field(default=10, ge=5, le=300)


class RouterCredentialUpdate(BaseModel):
    host: str | None = None
    port: int | None = None
    username: str | None = None
    password: str | None = None
    use_ssl: bool | None = None
    use_rest: bool | None = None
    verify_ssl: bool | None = None
    enabled: bool | None = None
    auto_block_enabled: bool | None = None
    hotspot_enabled: bool | None = None
    wifi_enabled: bool | None = None
    poll_interval_seconds: int | None = Field(default=None, ge=5, le=300)


class RouterCredentialRead(BaseModel):
    id: int
    name: str
    host: str
    port: int
    username: str
    use_ssl: bool
    use_rest: bool
    verify_ssl: bool
    enabled: bool
    auto_block_enabled: bool
    hotspot_enabled: bool
    wifi_enabled: bool
    poll_interval_seconds: int
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
