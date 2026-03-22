from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Greentech Network Monitoring System (GNMS)"
    api_prefix: str = "/api"
    debug: bool = False

    database_url: str = Field(
        default="postgresql+asyncpg://monitor:monitor@db:5432/network_monitor",
        alias="DATABASE_URL",
    )

    jwt_secret: str = Field(default="change-me", alias="JWT_SECRET")
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 8

    credential_encryption_key: str = Field(
        default="bJztXbmc1cgmQ7x5BhRlIlnFrV6e56RQgFK3lD3KCeY=",
        alias="CREDENTIAL_ENCRYPTION_KEY",
    )

    default_admin_username: str = Field(default="admin", alias="DEFAULT_ADMIN_USERNAME")
    default_admin_password: str = Field(default="admin123!", alias="DEFAULT_ADMIN_PASSWORD")

    abuseipdb_api_key: str | None = Field(default=None, alias="ABUSEIPDB_API_KEY")
    virustotal_api_key: str | None = Field(default=None, alias="VIRUSTOTAL_API_KEY")
    telegram_bot_token: str | None = Field(default=None, alias="TELEGRAM_BOT_TOKEN")
    telegram_chat_id: str | None = Field(default=None, alias="TELEGRAM_CHAT_ID")
    smtp_host: str | None = Field(default=None, alias="SMTP_HOST")
    smtp_port: int = Field(default=587, alias="SMTP_PORT")
    smtp_username: str | None = Field(default=None, alias="SMTP_USERNAME")
    smtp_password: str | None = Field(default=None, alias="SMTP_PASSWORD")
    smtp_from: str | None = Field(default=None, alias="SMTP_FROM")
    alert_email_to: str | None = Field(default=None, alias="ALERT_EMAIL_TO")

    external_ip_check_url: str = "https://api.ipify.org?format=json"
    geoip_url: str = "http://ip-api.com/json"
    default_scan_timeout_seconds: float = 1.0

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")


@lru_cache
def get_settings() -> Settings:
    return Settings()
