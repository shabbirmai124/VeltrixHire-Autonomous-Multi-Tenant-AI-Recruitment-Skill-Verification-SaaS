from __future__ import annotations

from datetime import datetime, timezone
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.core.rate_limit import check_sliding_window_rate_limit, extract_client_ip
from app.core.security import ApiHttpError, sanitize_external_url
from app.models.schemas import AssessmentSubmitRequest, CodeRunRequest, TelemetryRequest
from app.services.ai_engine import grade_assessment
from app.services.auth_dep import (
    ASSESSMENT_GRACE_SECONDS,
    ASSESSMENT_TIME_LIMIT_SECONDS,
    utc_now_iso,
)
from app.services.email import send_shortlist_alert_email
from app.services.sandbox import SandboxValidationError, execute_candidate_code
from app.services.store import get_memory_store, record_memory_trace
from app.services.vector import compute_final_score

router = APIRouter(prefix="/api/v1/assessments", tags=["assessments"])


def _sanitize_questions(questions: list[dict]) -> list[dict]:
    return [
        {"id": int(q["id"]), "question": str(q["question"])}
        for q in questions
    ]


def _remaining_seconds(started_at: str | None, limit_seconds: int) -> int:
    if not started_at:
        return limit_seconds
    started_dt = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
    elapsed = int((datetime.now(timezone.utc) - started_dt).total_seconds())
    return max(0, limit_seconds - elapsed)


@router.get("/{application_id}")
async def get_assessment(application_id: str) -> dict[str, object]:
    store = get_memory_store()
    app = store.applications.get(application_id)
    assess = store.assessments.get(application_id)
    job = store.jobs.get(app["job_id"]) if app else None
    if not app or not assess or not job:
        raise ApiHttpError(404, "Assessment not found.")

    limit_seconds = int(assess.get("time_limit_seconds", ASSESSMENT_TIME_LIMIT_SECONDS))
    remaining = (
        0
        if assess["status"] in {"submitted", "graded"}
        else _remaining_seconds(assess.get("assessment_started_at"), limit_seconds)
    )
    return {
        "application_id": application_id,
        "candidate_name": app["candidate_name"],
        "job_title": job["title"],
        "company_name": job["company_name"],
        "status": assess["status"],
        "time_limit_seconds": limit_seconds,
        "remaining_seconds": remaining,
        "assessment_started_at": assess.get("assessment_started_at"),
        "tab_switches": int(assess.get("tab_switches", 0)),
        "paste_burst_count": int(assess.get("paste_burst_count", 0)),
        "questions": _sanitize_questions(assess["questions"])
        if assess["status"] == "in_progress"
        else [],
        "technical_score": assess["technical_score"] if assess["status"] == "graded" else None,
        "final_score": app["final_score"] if assess["status"] == "graded" else None,
        "sandbox_language": assess.get("sandbox_language", "python"),
        "sandbox_code": assess.get("sandbox_code"),
        "sandbox_output": assess.get("sandbox_output"),
    }


@router.post("/{application_id}/start")
async def start_assessment(application_id: str) -> dict[str, object]:
    store = get_memory_store()
    assess = store.assessments.get(application_id)
    if not assess:
        raise ApiHttpError(404, "Assessment is unavailable for this application.")
    if assess["status"] in {"submitted", "graded"}:
        raise ApiHttpError(400, "This verification assessment has already been submitted.")
    if not assess.get("assessment_started_at"):
        assess["assessment_started_at"] = utc_now_iso()
        assess["status"] = "in_progress"

    limit_seconds = int(assess.get("time_limit_seconds", ASSESSMENT_TIME_LIMIT_SECONDS))
    return {
        "application_id": application_id,
        "status": "in_progress",
        "assessment_started_at": assess["assessment_started_at"],
        "time_limit_seconds": limit_seconds,
        "remaining_seconds": _remaining_seconds(
            assess["assessment_started_at"], limit_seconds
        ),
        "questions": _sanitize_questions(assess["questions"]),
    }


@router.post("/{application_id}/telemetry")
async def post_telemetry(
    application_id: str, body: TelemetryRequest
) -> dict[str, int]:
    store = get_memory_store()
    assess = store.assessments.get(application_id)
    if not assess:
        raise ApiHttpError(404, "Assessment not found.")
    if assess["status"] == "in_progress":
        assess["tab_switches"] = max(
            int(assess.get("tab_switches", 0)), body.tab_switches
        )
        assess["paste_burst_count"] = max(
            int(assess.get("paste_burst_count", 0)), body.paste_burst_count
        )
    return {
        "tab_switches": int(assess["tab_switches"]),
        "paste_burst_count": int(assess["paste_burst_count"]),
    }


@router.post("/{application_id}/run-code")
async def run_sandbox_code(
    request: Request, application_id: str, body: CodeRunRequest
):
    ip = extract_client_ip(dict(request.headers))
    rl = check_sliding_window_rate_limit(f"sandbox:{ip}", 30, 60.0)
    if not rl.allowed:
        return JSONResponse(
            {"detail": f"Rate limit exceeded. Retry in {rl.retry_after_seconds}s."},
            status_code=429,
            headers={"Retry-After": str(rl.retry_after_seconds)},
        )

    store = get_memory_store()
    assess = store.assessments.get(application_id)
    if not assess:
        raise ApiHttpError(404, "Assessment not found.")
    if assess["status"] != "in_progress":
        raise ApiHttpError(400, "Assessment must be active to run sandbox code.")

    try:
        result = execute_candidate_code(body.language, body.code)
    except SandboxValidationError as exc:
        raise ApiHttpError(exc.status, exc.message) from exc

    assess["sandbox_language"] = result["language"]
    assess["sandbox_code"] = body.code.strip()
    assess["sandbox_output"] = result.get("stderr") or result.get("stdout")
    return result


@router.post("/{application_id}/submit")
async def submit_assessment(
    application_id: str, body: AssessmentSubmitRequest
) -> dict[str, object]:
    store = get_memory_store()
    app = store.applications.get(application_id)
    assess = store.assessments.get(application_id)
    job = store.jobs.get(app["job_id"]) if app else None
    if not app or not assess or not job:
        raise ApiHttpError(404, "Assessment not found.")
    if assess["status"] in {"submitted", "graded"}:
        raise ApiHttpError(400, "Assessment has already been submitted.")
    if not assess.get("assessment_started_at"):
        raise ApiHttpError(400, "Assessment must be started before submitting answers.")

    started_dt = datetime.fromisoformat(
        str(assess["assessment_started_at"]).replace("Z", "+00:00")
    )
    now_dt = datetime.now(timezone.utc)
    time_taken = max(0, int((now_dt - started_dt).total_seconds()))
    limit_seconds = int(assess.get("time_limit_seconds", ASSESSMENT_TIME_LIMIT_SECONDS))
    if time_taken > limit_seconds + 180:
        raise ApiHttpError(
            400, "Submission window expired beyond the allowed server grace period."
        )

    overtime_flagged = time_taken > limit_seconds + ASSESSMENT_GRACE_SECONDS
    tab_switches = max(int(assess.get("tab_switches", 0)), body.tab_switches)
    paste_bursts = max(int(assess.get("paste_burst_count", 0)), body.paste_burst_count)

    answers_payload = [item.model_dump() for item in body.answers]
    grade_data, usage = grade_assessment(
        job["title"], assess["questions"], answers_payload
    )
    feedback = str(grade_data["grading_feedback"]).strip()
    if overtime_flagged:
        feedback = f"[Overtime submission flagged: {time_taken}s] {feedback}"

    tech_score = float(grade_data["technical_score"])
    final_score = compute_final_score(float(app["match_score"]), tech_score)

    assess["answers"] = answers_payload
    assess["question_evaluations"] = grade_data["question_evaluations"]
    assess["submitted_at"] = now_dt.isoformat()
    assess["time_taken_seconds"] = time_taken
    assess["tab_switches"] = tab_switches
    assess["paste_burst_count"] = paste_bursts
    assess["overtime_flagged"] = overtime_flagged
    assess["technical_score"] = tech_score
    assess["grading_feedback"] = feedback
    assess["status"] = "graded"

    if body.sandbox_code is not None:
        assess["sandbox_language"] = body.sandbox_language or "python"
        assess["sandbox_code"] = body.sandbox_code
        if body.sandbox_output is not None:
            assess["sandbox_output"] = body.sandbox_output

    app["technical_score"] = tech_score
    app["final_score"] = final_score
    app["stage"] = "Completed"

    record_memory_trace(
        store,
        job["employer_id"],
        "assessment_grade",
        usage.model,
        usage.prompt_tokens,
        usage.completion_tokens,
        usage.latency_ms,
    )

    emp = store.employers.get(job["employer_id"])
    raw_booking = (
        job.get("calendly_url") or (emp.get("calendly_url") if emp else None)
        if final_score >= 80
        else None
    )
    auto_booking_url = sanitize_external_url(raw_booking) if raw_booking else None
    if final_score >= 85 and emp and emp.get("email"):
        send_shortlist_alert_email(
            emp["email"],
            emp["company_name"],
            job["title"],
            app["candidate_name"],
            final_score,
            tech_score,
        )

    return {
        "application_id": application_id,
        "status": "graded",
        "technical_score": tech_score,
        "final_score": final_score,
        "overtime_flagged": overtime_flagged,
        "time_taken_seconds": time_taken,
        "tab_switches": tab_switches,
        "paste_burst_count": paste_bursts,
        "ai_latency_ms": usage.latency_ms,
        "auto_booking_url": auto_booking_url,
    }
