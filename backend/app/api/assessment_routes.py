from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, status

from app.core.security import get_supabase_admin
from app.schemas.assessment_schema import (
    AssessmentLobbyResponse,
    AssessmentStartResponse,
    AssessmentSubmitRequest,
    AssessmentSubmitResponse,
    CodeExecutionResponse,
    SandboxRunRequest,
    SanitizedQuestion,
    TechnicalQuestionInternal,
    TelemetryUpdateRequest,
)
from app.services.ai_service import grade_assessment
from app.services.demo_store import get_memory_store
from app.services.sandbox_service import SandboxValidationError, execute_candidate_code
from app.services.vector_service import compute_final_score

router = APIRouter(prefix="/assessments", tags=["assessments"])
ASSESSMENT_TIME_LIMIT_SECONDS = 720
ASSESSMENT_GRACE_SECONDS = 30


def _sanitize_questions(questions: list[dict[str, object]]) -> list[SanitizedQuestion]:
    return [
        SanitizedQuestion(id=int(q.get("id", 0)), question=str(q.get("question", "")))
        for q in questions
    ]


def _remaining_seconds(started_at: str | None, limit_seconds: int) -> int:
    if not started_at:
        return limit_seconds
    started_dt = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
    elapsed = int((datetime.now(timezone.utc) - started_dt).total_seconds())
    return max(0, limit_seconds - elapsed)


@router.get("/{application_id}", response_model=AssessmentLobbyResponse)
def get_assessment_lobby(application_id: str):
    supabase = get_supabase_admin()
    if supabase is not None:
        app = (
            supabase.table("applications")
            .select("id, job_id, candidate_name, match_score, final_score, stage")
            .eq("id", application_id)
            .maybe_single()
            .execute()
            .data
        )
        if not app:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found.")
        job = (
            supabase.table("jobs")
            .select("id, employer_id, title, company_name, calendly_url")
            .eq("id", app["job_id"])
            .maybe_single()
            .execute()
            .data
        )
        assess = (
            supabase.table("assessments")
            .select("*")
            .eq("application_id", application_id)
            .maybe_single()
            .execute()
            .data
        )
    else:
        store = get_memory_store()
        app = store.applications.get(application_id)
        assess = store.assessments.get(application_id)
        job = store.jobs.get(app["job_id"]) if app else None

    if not app or not job or not assess:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment is unavailable for this application.",
        )

    limit = int(assess.get("time_limit_seconds") or ASSESSMENT_TIME_LIMIT_SECONDS)
    started_at = assess.get("assessment_started_at")
    status_val = str(assess["status"])
    remaining = 0 if status_val in {"submitted", "graded"} else _remaining_seconds(started_at, limit)

    return AssessmentLobbyResponse(
        application_id=application_id,
        candidate_name=str(app["candidate_name"]),
        job_title=str(job["title"]),
        company_name=str(job["company_name"]),
        status=status_val,
        time_limit_seconds=limit,
        remaining_seconds=remaining,
        assessment_started_at=started_at,
        tab_switches=int(assess.get("tab_switches") or 0),
        paste_burst_count=int(assess.get("paste_burst_count") or 0),
        questions=_sanitize_questions(assess.get("questions") or []) if status_val == "in_progress" else [],
        technical_score=float(assess.get("technical_score") or 0) if status_val == "graded" else None,
        final_score=float(app.get("final_score") or 0) if status_val == "graded" else None,
    )


@router.post("/{application_id}/start", response_model=AssessmentStartResponse)
def start_assessment(application_id: str):
    supabase = get_supabase_admin()
    if supabase is not None:
        assess = (
            supabase.table("assessments")
            .select("*")
            .eq("application_id", application_id)
            .maybe_single()
            .execute()
            .data
        )
        if not assess:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found.")
        if assess.get("status") in {"submitted", "graded"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assessment already completed.")

        started_at = assess.get("assessment_started_at")
        if not started_at:
            started_at = datetime.now(timezone.utc).isoformat()
            supabase.table("assessments").update(
                {"assessment_started_at": started_at, "status": "in_progress"}
            ).eq("application_id", application_id).execute()

        limit = int(assess.get("time_limit_seconds") or ASSESSMENT_TIME_LIMIT_SECONDS)
        return AssessmentStartResponse(
            application_id=application_id,
            status="in_progress",
            assessment_started_at=str(started_at),
            time_limit_seconds=limit,
            remaining_seconds=_remaining_seconds(str(started_at), limit),
            questions=_sanitize_questions(assess.get("questions") or []),
        )

    store = get_memory_store()
    assess = store.assessments.get(application_id)
    if not assess:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found.")
    if assess["status"] in {"submitted", "graded"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assessment already completed.")

    if not assess.get("assessment_started_at"):
        assess["assessment_started_at"] = datetime.now(timezone.utc).isoformat()
        assess["status"] = "in_progress"

    limit = int(assess.get("time_limit_seconds") or ASSESSMENT_TIME_LIMIT_SECONDS)
    return AssessmentStartResponse(
        application_id=application_id,
        status="in_progress",
        assessment_started_at=str(assess["assessment_started_at"]),
        time_limit_seconds=limit,
        remaining_seconds=_remaining_seconds(str(assess["assessment_started_at"]), limit),
        questions=_sanitize_questions(assess.get("questions") or []),
    )


@router.post("/{application_id}/telemetry")
def update_telemetry(application_id: str, payload: TelemetryUpdateRequest):
    supabase = get_supabase_admin()
    if supabase is not None:
        assess = (
            supabase.table("assessments")
            .select("tab_switches, paste_burst_count")
            .eq("application_id", application_id)
            .maybe_single()
            .execute()
            .data
        )
        if assess:
            supabase.table("assessments").update(
                {
                    "tab_switches": max(int(assess.get("tab_switches") or 0), payload.tab_switches),
                    "paste_burst_count": max(int(assess.get("paste_burst_count") or 0), payload.paste_burst_count),
                }
            ).eq("application_id", application_id).execute()
        return {"ok": True}

    store = get_memory_store()
    assess = store.assessments.get(application_id)
    if assess:
        assess["tab_switches"] = max(int(assess.get("tab_switches") or 0), payload.tab_switches)
        assess["paste_burst_count"] = max(int(assess.get("paste_burst_count") or 0), payload.paste_burst_count)
    return {"ok": True}


@router.post("/{application_id}/run-code", response_model=CodeExecutionResponse)
def run_sandbox_code(application_id: str, payload: SandboxRunRequest):
    supabase = get_supabase_admin()
    if supabase is not None:
        exists = (
            supabase.table("assessments")
            .select("application_id")
            .eq("application_id", application_id)
            .maybe_single()
            .execute()
            .data
        )
    else:
        exists = get_memory_store().assessments.get(application_id)

    if not exists:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found.")

    try:
        return execute_candidate_code(payload.language, payload.code)
    except SandboxValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/{application_id}/submit", response_model=AssessmentSubmitResponse)
def submit_assessment(application_id: str, payload: AssessmentSubmitRequest):
    now = datetime.now(timezone.utc)
    supabase = get_supabase_admin()

    if supabase is not None:
        app = (
            supabase.table("applications")
            .select("id, job_id, match_score")
            .eq("id", application_id)
            .maybe_single()
            .execute()
            .data
        )
        assess = (
            supabase.table("assessments")
            .select("*")
            .eq("application_id", application_id)
            .maybe_single()
            .execute()
            .data
        )
        if not app or not assess:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found.")
        if assess.get("status") in {"submitted", "graded"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assessment has already been submitted.")

        job = (
            supabase.table("jobs")
            .select("id, employer_id, title, calendly_url")
            .eq("id", app["job_id"])
            .maybe_single()
            .execute()
            .data
        )
        started_str = assess.get("assessment_started_at") or now.isoformat()
        started_dt = datetime.fromisoformat(str(started_str).replace("Z", "+00:00"))
        elapsed = max(0, int((now - started_dt).total_seconds()))
        limit = int(assess.get("time_limit_seconds") or ASSESSMENT_TIME_LIMIT_SECONDS)
        overtime = elapsed > (limit + ASSESSMENT_GRACE_SECONDS)

        questions = [TechnicalQuestionInternal.model_validate(q) for q in (assess.get("questions") or [])]
        grade_data, grade_usage = grade_assessment(
            job_title=str(job["title"]) if job else "Software Engineer",
            questions=questions,
            answers=[a.model_dump() for a in payload.answers],
        )

        final_score = compute_final_score(float(app.get("match_score") or 0), grade_data.technical_score)
        tab_switches = max(int(assess.get("tab_switches") or 0), payload.tab_switches)
        paste_bursts = max(int(assess.get("paste_burst_count") or 0), payload.paste_burst_count)

        supabase.table("assessments").update(
            {
                "answers": [a.model_dump() for a in payload.answers],
                "question_evaluations": [e.model_dump() for e in grade_data.question_evaluations],
                "sandbox_language": payload.sandbox_language,
                "sandbox_code": payload.sandbox_code,
                "sandbox_output": payload.sandbox_output,
                "submitted_at": now.isoformat(),
                "time_taken_seconds": elapsed,
                "tab_switches": tab_switches,
                "paste_burst_count": paste_bursts,
                "overtime_flagged": overtime,
                "technical_score": grade_data.technical_score,
                "grading_feedback": grade_data.grading_feedback,
                "ai_latency_ms": grade_usage.latency_ms,
                "status": "graded",
            }
        ).eq("application_id", application_id).execute()

        supabase.table("applications").update(
            {
                "technical_score": grade_data.technical_score,
                "final_score": final_score,
                "stage": "Shortlisted" if final_score >= 80.0 else "Completed",
            }
        ).eq("id", application_id).execute()

        auto_booking_url = None
        if final_score >= 80.0 and job:
            emp = (
                supabase.table("employers")
                .select("calendly_url")
                .eq("id", job["employer_id"])
                .maybe_single()
                .execute()
                .data
            )
            auto_booking_url = job.get("calendly_url") or (emp.get("calendly_url") if emp else None)

        return AssessmentSubmitResponse(
            application_id=application_id,
            status="graded",
            technical_score=grade_data.technical_score,
            final_score=final_score,
            overtime_flagged=overtime,
            time_taken_seconds=elapsed,
            tab_switches=tab_switches,
            paste_burst_count=paste_bursts,
            ai_latency_ms=grade_usage.latency_ms,
            auto_booking_url=auto_booking_url,
        )

    store = get_memory_store()
    app = store.applications.get(application_id)
    assess = store.assessments.get(application_id)
    if not app or not assess:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found.")
    if assess["status"] in {"submitted", "graded"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Assessment has already been submitted.")

    job = store.jobs.get(app["job_id"])
    started_str = assess.get("assessment_started_at") or now.isoformat()
    started_dt = datetime.fromisoformat(str(started_str).replace("Z", "+00:00"))
    elapsed = max(0, int((now - started_dt).total_seconds()))
    limit = int(assess.get("time_limit_seconds") or ASSESSMENT_TIME_LIMIT_SECONDS)
    overtime = elapsed > (limit + ASSESSMENT_GRACE_SECONDS)

    questions = [TechnicalQuestionInternal.model_validate(q) for q in (assess.get("questions") or [])]
    grade_data, grade_usage = grade_assessment(
        job_title=str(job["title"]) if job else "Software Engineer",
        questions=questions,
        answers=[a.model_dump() for a in payload.answers],
    )
    final_score = compute_final_score(float(app.get("match_score") or 0), grade_data.technical_score)
    tab_switches = max(int(assess.get("tab_switches") or 0), payload.tab_switches)
    paste_bursts = max(int(assess.get("paste_burst_count") or 0), payload.paste_burst_count)

    assess.update(
        {
            "answers": [a.model_dump() for a in payload.answers],
            "question_evaluations": [e.model_dump() for e in grade_data.question_evaluations],
            "sandbox_language": payload.sandbox_language,
            "sandbox_code": payload.sandbox_code,
            "sandbox_output": payload.sandbox_output,
            "submitted_at": now.isoformat(),
            "time_taken_seconds": elapsed,
            "tab_switches": tab_switches,
            "paste_burst_count": paste_bursts,
            "overtime_flagged": overtime,
            "technical_score": grade_data.technical_score,
            "grading_feedback": grade_data.grading_feedback,
            "status": "graded",
        }
    )
    app["technical_score"] = grade_data.technical_score
    app["final_score"] = final_score
    app["stage"] = "Shortlisted" if final_score >= 80.0 else "Completed"

    return AssessmentSubmitResponse(
        application_id=application_id,
        status="graded",
        technical_score=grade_data.technical_score,
        final_score=final_score,
        overtime_flagged=overtime,
        time_taken_seconds=elapsed,
        tab_switches=tab_switches,
        paste_burst_count=paste_bursts,
        ai_latency_ms=grade_usage.latency_ms,
        auto_booking_url=job.get("calendly_url") if (final_score >= 80.0 and job) else None,
    )
