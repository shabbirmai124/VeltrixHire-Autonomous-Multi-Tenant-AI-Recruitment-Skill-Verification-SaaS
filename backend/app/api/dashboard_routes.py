from __future__ import annotations

import csv
import io
import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.security import (
    AuthenticatedEmployer,
    get_current_employer,
    get_supabase_admin,
    require_job_owner,
)
from app.schemas.application_schema import (
    LeaderboardCandidate,
    LeaderboardResponse,
    LeaderboardSummary,
    QuestionEvaluationItem,
)
from app.services.demo_store import build_demo_workspace

router = APIRouter(tags=["dashboard"])
PASS_GATE_THRESHOLD = 70.0


class BillingUpgradeRequest(BaseModel):
    payment_method: Literal["bkash", "nagad", "bank_transfer", "stripe"] = "bkash"
    contact_phone: str = Field(..., min_length=6, max_length=40)
    transaction_reference: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=500)


@router.get("/health")
def api_health():
    settings = get_settings()
    return {
        "status": "ok",
        "app_name": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "integrations": {
            "supabase_configured": settings.supabase_configured,
            "gemini_configured": settings.gemini_configured,
        },
    }


@router.get("/demo/workspace")
def get_demo_workspace():
    return build_demo_workspace()


@router.get("/demo/jobs/{job_id}")
def get_demo_job(job_id: str):
    workspace = build_demo_workspace()
    board = workspace["leaderboards"].get(job_id)
    if not board:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Demo job not found.")
    return board


@router.get("/jobs/{job_id}/leaderboard", response_model=LeaderboardResponse)
def get_job_leaderboard(
    job_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    job = require_job_owner(supabase, job_id, employer.id)
    apps = (
        supabase.table("applications")
        .select(
            "id, candidate_name, candidate_email, linkedin_github_url, years_of_experience, strongest_project, education, extracted_skills, semantic_similarity, rubric_score, match_score, technical_score, final_score, matched_strengths, missing_gaps, ai_reasoning_summary, ai_latency_ms, stage, resume_storage_path, created_at"
        )
        .eq("job_id", job_id)
        .order("final_score", desc=True)
        .execute()
        .data
        or []
    )
    app_ids = [str(a["id"]) for a in apps]
    assess_map: dict[str, dict[str, object]] = {}
    if app_ids:
        assess_rows = (
            supabase.table("assessments")
            .select(
                "application_id, questions, answers, question_evaluations, tab_switches, paste_burst_count, overtime_flagged, time_taken_seconds, grading_feedback, status"
            )
            .in_("application_id", app_ids)
            .execute()
            .data
            or []
        )
        assess_map = {str(r["application_id"]): r for r in assess_rows}

    candidates: list[LeaderboardCandidate] = []
    for app in apps:
        app_id = str(app["id"])
        assess = assess_map.get(app_id)
        q_evals: list[QuestionEvaluationItem] = []
        if assess:
            q_by_id = {int(q.get("id", 0)): str(q.get("question", "")) for q in (assess.get("questions") or [])}  # type: ignore[union-attr]
            a_by_id = {int(a.get("question_id", 0)): str(a.get("answer", "")) for a in (assess.get("answers") or [])}  # type: ignore[union-attr]
            for ev in assess.get("question_evaluations") or []:  # type: ignore[union-attr]
                qid = int(ev.get("question_id", 0))
                q_evals.append(
                    QuestionEvaluationItem(
                        question_id=qid,
                        question=q_by_id.get(qid, f"Question {qid}"),
                        answer=a_by_id.get(qid, ""),
                        score=float(ev.get("score", 0)),
                        critique=str(ev.get("critique", "")),
                    )
                )

        candidates.append(
            LeaderboardCandidate(
                id=app_id,
                candidate_name=str(app["candidate_name"]),
                candidate_email=str(app["candidate_email"]),
                linkedin_github_url=app.get("linkedin_github_url"),
                years_of_experience=float(app.get("years_of_experience") or 0),
                strongest_project=app.get("strongest_project"),
                education=app.get("education"),
                extracted_skills=list(app.get("extracted_skills") or []),
                semantic_similarity=float(app.get("semantic_similarity") or 0),
                rubric_score=float(app.get("rubric_score") or 0),
                match_score=float(app.get("match_score") or 0),
                technical_score=float(app.get("technical_score") or 0),
                final_score=float(app.get("final_score") or 0),
                matched_strengths=list(app.get("matched_strengths") or []),
                missing_gaps=list(app.get("missing_gaps") or []),
                ai_reasoning_summary=app.get("ai_reasoning_summary"),
                ai_latency_ms=int(app.get("ai_latency_ms") or 0),
                stage=app["stage"],
                has_resume_pdf=bool(app.get("resume_storage_path")),
                assessment_status=str(assess["status"]) if assess else None,
                tab_switches=int(assess.get("tab_switches") or 0) if assess else 0,
                paste_burst_count=int(assess.get("paste_burst_count") or 0) if assess else 0,
                overtime_flagged=bool(assess.get("overtime_flagged")) if assess else False,
                time_taken_seconds=assess.get("time_taken_seconds") if assess else None,  # type: ignore[arg-type]
                grading_feedback=assess.get("grading_feedback") if assess else None,  # type: ignore[arg-type]
                question_evaluations=q_evals,
                created_at=str(app["created_at"]),
            )
        )

    passed_gate = sum(1 for c in candidates if c.match_score >= PASS_GATE_THRESHOLD)
    completed_ver = sum(1 for c in candidates if c.assessment_status == "graded")
    shortlisted = sum(1 for c in candidates if c.stage == "Shortlisted")
    avg_final = round(sum(c.final_score for c in candidates) / len(candidates), 1) if candidates else 0.0

    return LeaderboardResponse(
        job_id=str(job["id"]),
        job_title=str(job["title"]),
        company_name=str(job["company_name"]),
        summary=LeaderboardSummary(
            total_applied=len(candidates),
            passed_cv_gate=passed_gate,
            completed_verification=completed_ver,
            shortlisted_count=shortlisted,
            avg_final_score=avg_final,
        ),
        candidates=candidates,
    )


@router.get("/jobs/{job_id}/export.csv")
def export_leaderboard_csv(
    job_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    board = get_job_leaderboard(job_id, employer)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Candidate Name",
            "Email",
            "Stage",
            "Final Score",
            "CV Match Score",
            "Live Technical Score",
            "Semantic Similarity %",
            "Years Experience",
            "Tab Switches",
            "Paste Bursts",
            "Overtime Flagged",
            "Core Skills",
        ]
    )
    for c in board.candidates:
        writer.writerow(
            [
                c.candidate_name,
                c.candidate_email,
                c.stage,
                c.final_score,
                c.match_score,
                c.technical_score,
                c.semantic_similarity,
                c.years_of_experience,
                c.tab_switches,
                c.paste_burst_count,
                c.overtime_flagged,
                ", ".join(c.extracted_skills),
            ]
        )

    filename = f"veltrixhire-{job_id[:8]}-candidates.csv"
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/applications/{application_id}/resume-url")
def get_resume_signed_url(
    application_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    supabase = get_supabase_admin()
    settings = get_settings()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    app = (
        supabase.table("applications")
        .select("id, job_id, resume_storage_path")
        .eq("id", application_id)
        .maybe_single()
        .execute()
        .data
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    require_job_owner(supabase, str(app["job_id"]), employer.id)

    path = app.get("resume_storage_path")
    if not path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No resume file attached to this application.")

    signed = supabase.storage.from_(settings.supabase_storage_bucket).create_signed_url(str(path), 60)
    signed_url = signed.get("signedURL") or signed.get("signedUrl")
    if not signed_url:
        raise HTTPException(status_code=500, detail="Failed to generate signed resume download URL.")
    return {"signed_url": signed_url, "expires_in_seconds": 60}


@router.get("/analytics/overview")
def get_analytics_overview(employer: AuthenticatedEmployer = Depends(get_current_employer)):
    supabase = get_supabase_admin()
    settings = get_settings()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    jobs = (
        supabase.table("jobs")
        .select("id, is_active")
        .eq("employer_id", employer.id)
        .execute()
        .data
        or []
    )
    job_ids = [str(j["id"]) for j in jobs]
    apps = (
        supabase.table("applications")
        .select("id, match_score, technical_score, final_score, stage, ai_latency_ms")
        .in_("job_id", job_ids)
        .execute()
        .data
        or []
        if job_ids
        else []
    )
    traces = (
        supabase.table("ai_traces")
        .select("id, operation, model, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, latency_ms, status, created_at")
        .eq("employer_id", employer.id)
        .order("created_at", desc=True)
        .limit(20)
        .execute()
        .data
        or []
    )

    total_applicants = len(apps)
    passed = sum(1 for a in apps if float(a.get("match_score") or 0) >= 70.0)
    completed = sum(1 for a in apps if a.get("stage") in {"Completed", "Shortlisted"})
    shortlisted = sum(1 for a in apps if a.get("stage") == "Shortlisted")

    avg_match = round(sum(float(a.get("match_score") or 0) for a in apps) / total_applicants, 1) if total_applicants else 0.0
    avg_tech = round(sum(float(a.get("technical_score") or 0) for a in apps) / total_applicants, 1) if total_applicants else 0.0
    avg_final = round(sum(float(a.get("final_score") or 0) for a in apps) / total_applicants, 1) if total_applicants else 0.0
    avg_lat = round(sum(int(a.get("ai_latency_ms") or 0) for a in apps) / total_applicants) if total_applicants else 0

    buckets = [
        {"label": "80-100", "count": sum(1 for a in apps if float(a.get("final_score") or 0) >= 80)},
        {"label": "60-79", "count": sum(1 for a in apps if 60 <= float(a.get("final_score") or 0) < 80)},
        {"label": "40-59", "count": sum(1 for a in apps if 40 <= float(a.get("final_score") or 0) < 60)},
        {"label": "0-39", "count": sum(1 for a in apps if float(a.get("final_score") or 0) < 40)},
    ]

    langfuse_enabled = bool(settings.langfuse_public_key.strip() and settings.langfuse_secret_key.strip())
    return {
        "total_jobs": len(jobs),
        "active_jobs": sum(1 for j in jobs if j.get("is_active")),
        "total_applicants": total_applicants,
        "passed_cv_gate": passed,
        "completed_assessments": completed,
        "shortlisted_count": shortlisted,
        "avg_match_score": avg_match,
        "avg_technical_score": avg_tech,
        "avg_final_score": avg_final,
        "avg_ai_latency_ms": avg_lat,
        "total_ai_tokens": sum(int(t.get("total_tokens") or 0) for t in traces),
        "total_estimated_cost_usd": round(sum(float(t.get("estimated_cost_usd") or 0) for t in traces), 6),
        "score_distribution": buckets,
        "recent_traces": traces,
        "langfuse_enabled": langfuse_enabled,
        "e2b_enabled": bool(settings.e2b_api_key.strip()),
        "observability_note": (
            "Langfuse tracing & PostgreSQL ai_traces telemetry active."
            if langfuse_enabled
            else "Built-in PostgreSQL ai_traces telemetry active (set LANGFUSE_PUBLIC_KEY & LANGFUSE_SECRET_KEY to stream external spans)."
        ),
    }


@router.get("/billing/status")
def get_billing_status(employer: AuthenticatedEmployer = Depends(get_current_employer)):
    supabase = get_supabase_admin()
    settings = get_settings()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    active_jobs = (
        supabase.table("jobs")
        .select("id")
        .eq("employer_id", employer.id)
        .eq("is_active", True)
        .execute()
        .data
        or []
    )
    is_pro = employer.plan_tier == "pro_monthly"
    return {
        "company_name": employer.company_name,
        "plan_tier": employer.plan_tier,
        "active_jobs_count": len(active_jobs),
        "max_active_jobs": None if is_pro else 1,
        "screenings_used": employer.screenings_used,
        "max_screenings": None if is_pro else employer.max_screenings,
        "stripe_payment_link": settings.stripe_payment_link.strip() or None,
        "global_price_usd": 49,
        "local_price_bdt": 4999,
    }


@router.post("/billing/upgrade-request", status_code=status.HTTP_201_CREATED)
def submit_upgrade_request(
    payload: BillingUpgradeRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    res = (
        supabase.table("billing_requests")
        .insert(
            {
                "employer_id": employer.id,
                "payment_method": payload.payment_method,
                "contact_phone": payload.contact_phone.strip(),
                "transaction_reference": payload.transaction_reference.strip() if payload.transaction_reference else None,
                "notes": payload.notes.strip() if payload.notes else None,
                "status": "pending",
            }
        )
        .execute()
    )
    row = (res.data or [None])[0]
    return {
        "id": str(row["id"]) if row else str(uuid.uuid4()),
        "payment_method": payload.payment_method,
        "status": "pending",
        "message": "Upgrade request logged. Our onboarding team will verify your reference and activate Veltrix Pro.",
        "created_at": str(row.get("created_at")) if row else datetime.now(timezone.utc).isoformat(),
    }
