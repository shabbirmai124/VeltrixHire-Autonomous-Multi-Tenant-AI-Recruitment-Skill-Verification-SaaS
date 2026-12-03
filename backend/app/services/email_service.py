import logging

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)


async def send_resend_email(
    settings: Settings,
    to_email: str,
    subject: str,
    html_body: str,
) -> bool:
    """Send transactional email via Resend API when RESEND_API_KEY is configured."""
    api_key = settings.resend_api_key.strip()
    if not api_key or not to_email.strip():
        return False

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": settings.resend_from_email,
                    "to": [to_email],
                    "subject": subject,
                    "html": html_body,
                },
            )
            return resp.status_code in (200, 201, 202)
    except Exception as exc:
        logger.warning("Resend email delivery skipped due to network error: %s", exc)
        return False


async def notify_candidate_assessment_unlocked(
    settings: Settings,
    candidate_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    application_id: str,
) -> bool:
    """Email candidate their direct link to complete the 12-minute test on desktop."""
    assessment_link = f"{settings.app_public_url.rstrip('/')}/assessment/{application_id}"
    html = (
        f"<p>Hi {candidate_name},</p>"
        f"<p>Your application for <strong>{job_title}</strong> at <strong>{company_name}</strong> "
        "cleared our AI skill alignment review.</p>"
        "<p>Complete your personalized 12-minute technical verification at any time on a desktop browser:</p>"
        f'<p><a href="{assessment_link}">Start 12-Minute Skill Verification</a></p>'
        "<p>— VeltrixHire Autonomous Screening</p>"
    )
    return await send_resend_email(
        settings=settings,
        to_email=candidate_email,
        subject=f"Next Step: 12-Minute Technical Verification for {job_title}",
        html_body=html,
    )


async def notify_employer_top_candidate(
    settings: Settings,
    employer_email: str,
    job_title: str,
    candidate_name: str,
    final_score: float,
    job_id: str,
) -> bool:
    """Alert hiring manager immediately when a candidate scores >= 85."""
    board_link = f"{settings.app_public_url.rstrip('/')}/dashboard/jobs/{job_id}"
    html = (
        f"<p><strong>High-Signal Candidate Alert ({final_score}/100)</strong></p>"
        f"<p><strong>{candidate_name}</strong> completed the live technical verification for "
        f"<strong>{job_title}</strong> with a composite Veltrix Score of <strong>{final_score}/100</strong>.</p>"
        f'<p><a href="{board_link}">Inspect Full Critique &amp; Leaderboard</a></p>'
    )
    return await send_resend_email(
        settings=settings,
        to_email=employer_email,
        subject=f"[VeltrixHire] {candidate_name} scored {final_score}/100 for {job_title}",
        html_body=html,
    )
