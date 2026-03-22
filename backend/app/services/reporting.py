from __future__ import annotations

from io import BytesIO
from typing import Iterable

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


class ReportingService:
    def build_pdf(self, title: str, summary: dict, alerts: Iterable[dict]) -> bytes:
        buffer = BytesIO()
        pdf = canvas.Canvas(buffer, pagesize=A4)
        width, height = A4
        y = height - 40
        pdf.setFont("Helvetica-Bold", 18)
        pdf.drawString(40, y, title)
        y -= 30
        pdf.setFont("Helvetica", 10)
        for key, value in summary.items():
            pdf.drawString(40, y, f"{key}: {value}")
            y -= 16
        y -= 10
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(40, y, "Alerts")
        y -= 20
        pdf.setFont("Helvetica", 10)
        for alert in alerts:
            if y < 60:
                pdf.showPage()
                y = height - 40
                pdf.setFont("Helvetica", 10)
            pdf.drawString(40, y, f"[{alert['severity']}] {alert['title']}")
            y -= 14
            pdf.drawString(50, y, alert["description"][:100])
            y -= 18
        pdf.save()
        return buffer.getvalue()


reporting_service = ReportingService()
