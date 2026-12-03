from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from supabase import Client

from app.core.clients import get_supabase_admin_client
from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.schemas.assessments import (
    AssessmentLobbyResponse,
    AssessmentStartResponse,
    AssessmentSubmitResponse,
    CodeExecutionRequest,
    CodeExecutionResponse,
    SanitizedQuestion,
    SubmitAssessmentRequest,
    TelemetryRequest,
)
from app.services.email_service import notify_employer_top_candidate
from app.services.gemini_engine import AIEngineProtocol, get_ai_engine
from app.services.observability import emit_langfuse_trace, record_ai_trace
from app.services.sandbox_runner import execute_candidate_code
from app.services.vector_ranker import compute_final_score

router = APIRouter(tags=["assessments"])
settings = get_settings()


def _sanitize_questions(questions: list[dict]) -> list[SanitizedQuestion]:
    """Strip expected_concepts and internal rubric fields before returning to browser."""
    return [
        SanitizedQuestion(id=int(q["id"]), question=str(q["question"]))
        for q in (questions or [])
    ]


def _parse_iso_dt(value: str | datetime | None) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _compute_remaining_seconds(started_at: datetime | None, limit_seconds: int) -> int:
    if started_at is None:
        return limit_seconds
    elapsed = int((datetime.now(timezone.utc) - started_at).total_seconds())
    return max(0, limit_seconds - elapsed)


def _load_assessment_bundle(supabase: Client, application_id: str) -> tuple[dict, dict, dict]:
    app_res = (
        supabase.table("applications")
        .select("id, job_id, candidate_name, match_score, final_score, stage")
        .eq("id", application_id)
        .maybe_single()
        .execute()
    )
    app = app_res.data if app_res else None
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found.")

    job_res = (
        supabase.table("jobs")
        .select("id, employer_id, title, company_name, calendly_url")
        .eq("id", app["job_id"])
        .maybe_single()
        .execute()
    )
    job = job_res.data if job_res else None

    assess_res = (
        supabase.table("assessments")
        .select("*")
        .eq("application_id", application_id)
        .maybe_single()
        .execute()
    )
    assess = assess_res.data if assess_res else None
    if not assess or not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment is unavailable for this application.",
        )

    return app, job, assess


@router.get("/assessments/{application_id}", response_model=AssessmentLobbyResponse)
async def get_assessment_state(
    application_id: str,
    supabase: Client = Depends(get_supabase_admin_client),
) -> AssessmentLobbyResponse:
    """Return candidate lobby info or resume in-progress timer without exposing rubrics."""
    app, job, assess = _load_assessment_bundle(supabase, application_id)
    started_dt = _parse_iso_dt(assess.get("assessment_started_at"))
    limit_seconds = int(assess.get("time_limit_seconds") or settings.assessment_time_limit_seconds)
    remaining = _compute_remaining_seconds(started_dt, limit_seconds)

    status_val = str(assess["status"])
    questions = (
        _sanitize_questions(assess.get("questions") or [])
        if status_val == "in_progress"
        else []
    )

    return AssessmentLobbyResponse(
        application_id=application_id,
        candidate_name=str(app["candidate_name"]),
        job_title=str(job["title"]),
        company_name=str(job["company_name"]),
        status=status_val,
        time_limit_seconds=limit_seconds,
        remaining_seconds=0 if status_val in ("submitted", "graded") else remaining,
        assessment_started_at=started_dt,
        tab_switches=int(assess.get("tab_switches") or 0),
        paste_burst_count=int(assess.get("paste_burst_count") or 0),
        questions=questions,
        technical_score=float(assess["technical_score"]) if status_val == "graded" else None,
        final_score=float(app["final_score"]) if status_val == "graded" else None,
    )


@router.post("/assessments/{application_id}/start", response_model=AssessmentStartResponse)
async def start_assessment(
    application_id: str,
    supabase: Client = Depends(get_supabase_admin_client),
) -> AssessmentStartResponse:
    """Lock server-side assessment_started_at timestamp and return sanitized questions."""
    _app, _job, assess = _load_assessment_bundle(supabase, application_id)
    if assess["status"] in ("submitted", "graded"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This verification assessment has already been submitted.",
        )

    limit_seconds = int(assess.get("time_limit_seconds") or settings.assessment_time_limit_seconds)
    started_dt = _parse_iso_dt(assess.get("assessment_started_at"))

    if started_dt is None:
        started_dt = datetime.now(timezone.utc)
        supabase.table("assessments").update(
            {
                "assessment_started_at": started_dt.isoformat(),
                "status": "in_progress",
            }
        ).eq("application_id", application_id).execute()

    remaining = _compute_remaining_seconds(started_dt, limit_seconds)
    return AssessmentStartResponse(
        application_id=application_id,
        status="in_progress",
        assessment_started_at=started_dt,
        time_limit_seconds=limit_seconds,
        remaining_seconds=remaining,
        questions=_sanitize_questions(assess.get("questions") or []),
    )


@router.post("/assessments/{application_id}/telemetry")
async def record_assessment_telemetry(
    application_id: str,
    payload: TelemetryRequest,
    supabase: Client = Depends(get_supabase_admin_client),
) -> dict[str, int]:
    """Persist monotonic tab-switch and external paste-burst integrity telemetry."""
    _app, _job, assess = _load_assessment_bundle(supabase, application_id)
    if assess["status"] != "in_progress":
        return {
            "tab_switches": int(assess.get("tab_switches") or 0),
            "paste_burst_count": int(assess.get("paste_burst_count") or 0),
        }

    next_tabs = max(int(assess.get("tab_switches") or 0), payload.tab_switches)
    next_pastes = max(int(assess.get("paste_burst_count") or 0), payload.paste_burst_count)
    supabase.table("assessments").update(
        {"tab_switches": next_tabs, "paste_burst_count": next_pastes}
    ).eq("application_id", application_id).execute()

    return {"tab_switches": next_tabs, "paste_burst_count": next_pastes}


@router.post(
    "/assessments/{application_id}/run-code",
    response_model=CodeExecutionResponse,
    dependencies=[Depends(rate_limit("sandbox_run", settings.rate_limit_ai_per_minute))],
)
async def run_sandbox_code(
    application_id: str,
    payload: CodeExecutionRequest,
    supabase: Client = Depends(get_supabase_admin_client),
) -> CodeExecutionResponse:
    """Validate syntax and optionally execute candidate code inside E2B Cloud Sandbox."""
    _app, _job, assess = _load_assessment_bundle(supabase, application_id)
    if assess["status"] != "in_progress":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assessment must be active to run sandbox code.",
        )

    result = await execute_candidate_code(
        language=payload.language,
        code=payload.code,
        settings=settings,
    )
    supabase.table("assessments").update(
        {
            "sandbox_language": result.language,
            "sandbox_code": payload.code.strip(),
            "sandbox_output": result.stderr or result.stdout,
        }
    ).eq("application_id", application_id).execute()
    return result


@router.post(
    "/assessments/{application_id}/submit",
    response_model=AssessmentSubmitResponse,
    dependencies=[Depends(rate_limit("submit_assessment", settings.rate_limit_ai_per_minute))],
)
async def submit_assessment(
    application_id: str,
    payload: SubmitAssessmentRequest,
    background_tasks: BackgroundTasks,
    supabase: Client = Depends(get_supabase_admin_client),
    ai_engine: AIEngineProtocol = Depends(get_ai_engine),
) -> AssessmentSubmitResponse:
    """Verify server clock, grade answers via Gemini, and compute composite final_score."""
    app, job, assess = _load_assessment_bundle(supabase, application_id)
    if assess["status"] in ("submitted", "graded"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assessment has already been submitted.",
        )

    started_dt = _parse_iso_dt(assess.get("assessment_started_at"))
    if started_dt is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assessment must be started before submitting answers.",
        )

    now_dt = datetime.now(timezone.utc)
    limit_seconds = int(assess.get("time_limit_seconds") or settings.assessment_time_limit_seconds)
    time_taken_seconds = max(0, int((now_dt - started_dt).total_seconds()))
    allowed_with_grace = limit_seconds + settings.assessment_grace_seconds

    if time_taken_seconds > limit_seconds + 180:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Submission window expired beyond the allowed server grace period.",
        )

    overtime_flagged = time_taken_seconds > allowed_with_grace
    tab_switches = max(int(assess.get("tab_switches") or 0), payload.tab_switches)
    paste_bursts = max(int(assess.get("paste_burst_count") or 0), payload.paste_burst_count)

    grade_result, ai_latency_ms = ai_engine.grade_assessment(
        job_title=str(job["title"]),
        questions=list(assess.get("questions") or []),
        answers=payload.answers,
    )
    usage = getattr(ai_engine, "last_usage", None) or {}
    grade_model = str(usage.get("model") or settings.gemini_flash_model)
    grade_in = int(usage.get("prompt_tokens") or 0)
    grade_out = int(usage.get("completion_tokens") or 0)

    feedback = grade_result.grading_feedback.strip()
    if overtime_flagged:
        feedback = f"[Overtime submission flagged: {time_taken_seconds}s] {feedback}"

    technical_score = round(float(grade_result.technical_score), 1)
    final_score = compute_final_score(
        match_score=float(app["match_score"]),
        technical_score=technical_score,
    )

    answers_dump = [a.model_dump() for a in payload.answers]
    evals_dump = [e.model_dump() for e in grade_result.question_evaluations]
    emp_id = str(job["employer_id"])

    assess_updates = {
        "answers": answers_dump,
        "question_evaluations": evals_dump,
        "submitted_at": now_dt.isoformat(),
        "time_taken_seconds": time_taken_seconds,
        "tab_switches": tab_switches,
        "paste_burst_count": paste_bursts,
        "overtime_flagged": overtime_flagged,
        "technical_score": technical_score,
        "grading_feedback": feedback,
        "ai_latency_ms": ai_latency_ms,
        "status": "graded",
    }
    if payload.sandbox_code:
        assess_updates["sandbox_language"] = payload.sandbox_language or "python"
        assess_updates["sandbox_code"] = payload.sandbox_code
        if payload.sandbox_output:
            assess_updates["sandbox_output"] = payload.sandbox_output

    supabase.table("assessments").update(assess_updates).eq("application_id", application_id).execute()

    supabase.table("applications").update(
        {
            "technical_score": technical_score,
            "final_score": final_score,
            "stage": "Completed",
        }
    ).eq("id", application_id).execute()

    record_ai_trace(
        supabase,
        employer_id=emp_id,
        job_id=str(job["id"]),
        application_id=application_id,
        operation="assessment_grade",
        model=grade_model,
        prompt_tokens=grade_in,
        completion_tokens=grade_out,
        latency_ms=ai_latency_ms,
    )
    background_tasks.add_task(
        emit_langfuse_trace,
        settings,
        f"grade-{application_id}",
        "assessment_grade",
        grade_model,
        grade_in,
        grade_out,
        ai_latency_ms,
        {"application_id": application_id, "final_score": final_score},
    )

    emp_res = (
        supabase.table("employers")
        .select("email, calendly_url")
        .eq("id", emp_id)
        .maybe_single()
        .execute()
    )
    emp_data = emp_res.data if emp_res and emp_res.data else {}
    auto_booking_url = None
    if final_score >= 80.0:
        raw_cal = job.get("calendly_url") or emp_data.get("calendly_url")
        if raw_cal and str(raw_cal).strip():
            auto_booking_url = str(raw_cal).strip()

    if final_score >= 85.0 and emp_data.get("email"):
        background_tasks.add_task(
            notify_employer_top_candidate,
            settings=settings,
            employer_email=str(emp_data["email"]),
            job_title=str(job["title"]),
            candidate_name=str(app["candidate_name"]),
            final_score=final_score,
            job_id=str(job["id"]),
        )

    return AssessmentSubmitResponse(
        application_id=application_id,
        status="graded",
        technical_score=technical_score,
        final_score=final_score,
        overtime_flagged=overtime_flagged,
        time_taken_seconds=time_taken_seconds,
        tab_switches=tab_switches,
        paste_burst_count=paste_bursts,
        ai_latency_ms=ai_latency_ms,
        auto_booking_url=auto_booking_url,
    )
