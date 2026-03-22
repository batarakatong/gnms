from __future__ import annotations

import asyncio
import smtplib
from email.message import EmailMessage

import httpx

from app.core.config import get_settings


settings = get_settings()


class NotificationDispatcher:
    async def dispatch(self, alert: dict) -> None:
        await asyncio.gather(
            self._send_email(alert),
            self._send_telegram(alert),
            return_exceptions=True,
        )

    async def _send_email(self, alert: dict) -> None:
        if not all([settings.smtp_host, settings.smtp_username, settings.smtp_password, settings.alert_email_to, settings.smtp_from]):
            return

        def _send() -> None:
            message = EmailMessage()
            message["Subject"] = f"[{alert['severity'].upper()}] {alert['title']}"
            message["From"] = settings.smtp_from
            message["To"] = settings.alert_email_to
            message.set_content(f"{alert['description']}\n\nSource: {alert.get('source_ip')}\nDetails: {alert.get('metadata')}")
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port) as smtp:
                smtp.starttls()
                smtp.login(settings.smtp_username, settings.smtp_password)
                smtp.send_message(message)

        await asyncio.to_thread(_send)

    async def _send_telegram(self, alert: dict) -> None:
        if not settings.telegram_bot_token or not settings.telegram_chat_id:
            return
        text = (
            f"*{alert['title']}*\n"
            f"Severity: `{alert['severity']}`\n"
            f"{alert['description']}\n"
            f"Source: `{alert.get('source_ip', '-')}`"
        )
        url = f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage"
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.post(url, json={"chat_id": settings.telegram_chat_id, "text": text, "parse_mode": "Markdown"})


notification_dispatcher = NotificationDispatcher()
