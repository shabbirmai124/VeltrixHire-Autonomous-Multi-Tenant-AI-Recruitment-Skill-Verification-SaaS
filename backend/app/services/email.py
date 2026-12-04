from __future__ import annotations

import html
import json
from urllib import request as urllib_request

from app.core.config import get_settings


def _send_resend_email(to_email: str, subject: str, body_html: str) -> None:
    settings = get_settings()
    if not settings.resend_api_key:
        return
    try:
        req = urllib_request.Request(
            "https://api.resend.com/emails",
            data=json.dumps(
                {
                    "from": settings.resend_from_email,
                    "to": [to_email],
                    "subject": subject,
                    "html": body_html,
                }
            ).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {settings.resend_api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        urllib_request.urlopen(req, timeout=5).close()
    except Exception:
        pass


def send_assessment_invite_email(
    candidate_email: str,
    candidate_name: str,
    company_name: str,
    job_title: str,
    match_score: float,
    assessment_path: str,
) -> None:
    settings = get_settings()
    safe_name = html.escape(candidate_name)
    safe_company = html.escape(company_name)
    safe_title = html.escape(job_title)
    full_url = f"{settings.app_public_url.rstrip('/')}{assessment_path}"
    safe_url = html.escape(full_url)
    _send_resend_email(
        candidate_email,
        f"Next step at {company_name}: 12-minute skill verification ({job_title})",
        (
            f"<p>Hi {safe_name},</p>"
            f"<p>Your resume matched <strong>{match_score:.1f}/100</strong> for "
            f"<strong>{safe_title}</strong> at {safe_company}.</p>"
            f'<p><a href="{safe_url}">Start 12-minute verification</a></p>'
        ),
    )


def send_shortlist_alert_email(
    employer_email: str,
    company_name: str,
    job_title: str,
    candidate_name: str,
    final_score: float,
    technical_score: float,
) -> None:
    safe_company = html.escape(company_name)
    safe_title = html.escape(job_title)
    safe_cand = html.escape(candidate_name)
    _send_resend_email(
        employer_email,
        f"[{company_name}] Top candidate verified ({final_score:.1f}/100) for {job_title}",
        (
            f"<p>{safe_cand} completed verification for <strong>{safe_title}</strong> at {safe_company}.</p>"
            f"<p>Final Composite: <strong>{final_score:.1f}/100</strong> · Technical Score: <strong>{technical_score:.1f}/100</strong></p>"
        ),
    )
