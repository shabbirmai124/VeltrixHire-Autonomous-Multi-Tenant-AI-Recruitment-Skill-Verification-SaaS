from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, Header, Request

from app.core.security import (
    ApiHttpError,
    AuthenticatedEmployer,
    LOCAL_SESSION_COOKIE,
    assert_cookie_mutation_safe,
    extract_cookie_value,
    verify_local_session_token,
)
from app.services.store import get_memory_store, get_supabase_admin_client

PASS_GATE_THRESHOLD = 70.0
ASSESSMENT_TIME_LIMIT_SECONDS = 720
ASSESSMENT_GRACE_SECONDS = 30
VALID_STAGES = {"Applied", "Testing", "Completed", "Shortlisted", "Rejected"}


def to_leaderboard_candidate(
    app_row: dict[str, Any], assess: dict[str, Any] | None = None
) -> dict[str, Any]:
    return {
        "id": app_row["id"],
        "candidate_name": app_row["candidate_name"],
        "candidate_email": app_row["candidate_email"],
        "linkedin_github_url": app_row.get("linkedin_github_url"),
        "years_of_experience": float(app_row.get("years_of_experience", 0)),
        "strongest_project": app_row.get("strongest_project"),
        "education": app_row.get("education"),
        "extracted_skills": list(app_row.get("extracted_skills", [])),
        "semantic_similarity": float(app_row.get("semantic_similarity", 0)),
        "rubric_score": float(app_row.get("rubric_score", 0)),
        "match_score": float(app_row.get("match_score", 0)),
        "technical_score": float(app_row.get("technical_score", 0)),
        "final_score": float(app_row.get("final_score", 0)),
        "matched_strengths": list(app_row.get("matched_strengths", [])),
        "missing_gaps": list(app_row.get("missing_gaps", [])),
        "ai_reasoning_summary": app_row.get("ai_reasoning_summary"),
        "ai_latency_ms": int(app_row.get("ai_latency_ms", 0)),
        "stage": app_row["stage"],
        "has_resume_pdf": bool(app_row.get("resume_storage_path")),
        "assessment_status": assess.get("status") if assess else None,
        "tab_switches": int(assess.get("tab_switches", 0)) if assess else 0,
        "paste_burst_count": int(assess.get("paste_burst_count", 0)) if assess else 0,
        "overtime_flagged": bool(assess.get("overtime_flagged", False)) if assess else False,
        "time_taken_seconds": assess.get("time_taken_seconds") if assess else None,
        "grading_feedback": assess.get("grading_feedback") if assess else None,
        "question_evaluations": list(assess.get("question_evaluations", [])) if assess else [],
        "created_at": app_row["created_at"],
    }


def _authenticate_from_supabase(authorization: str | None) -> AuthenticatedEmployer:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise ApiHttpError(401, "Missing Bearer token.")
    token = authorization.split(" ", 1)[1].strip()
    supabase = get_supabase_admin_client()
    if supabase is None:
        raise ApiHttpError(500, "Supabase admin client unavailable.")
    user_resp = supabase.auth.get_user(token)
    user = getattr(user_resp, "user", None)
    if user is None:
        raise ApiHttpError(401, "Invalid or expired session token.")

    user_id = str(user.id)
    email = str(user.email or "")
    meta = getattr(user, "user_metadata", None) or {}
    company_name = str(meta.get("company_name") or (email.split("@")[0] if email else "Workspace")).strip()

    emp_res = supabase.table("employers").select("*").eq("id", user_id).maybe_single().execute()
    emp_data = getattr(emp_res, "data", None)
    if not emp_data:
        inserted = (
            supabase.table("employers")
            .insert(
                {
                    "id": user_id,
                    "company_name": company_name,
                    "email": email,
                    "plan_tier": "free_pilot",
                    "max_screenings": 15,
                    "screenings_used": 0,
                }
            )
            .execute()
        )
        emp_data = (inserted.data or [{}])[0]

    return AuthenticatedEmployer(
        id=str(emp_data.get("id", user_id)),
        actor_user_id=user_id,
        email=str(emp_data.get("email", email)),
        actor_email=email,
        company_name=str(emp_data.get("company_name", company_name)),
        role="owner",
        plan_tier=str(emp_data.get("plan_tier", "free_pilot")),
        max_screenings=int(emp_data.get("max_screenings", 15)),
        screenings_used=int(emp_data.get("screenings_used", 0)),
        calendly_url=emp_data.get("calendly_url"),
    )


def get_current_employer(
    request: Request,
    authorization: str | None = Header(default=None),
) -> AuthenticatedEmployer:
    supabase = get_supabase_admin_client()
    if supabase is not None:
        return _authenticate_from_supabase(authorization)

    cookie_header = request.headers.get("cookie")
    raw_token = extract_cookie_value(cookie_header, LOCAL_SESSION_COOKIE)
    if not raw_token and authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization.split(" ", 1)[1].strip()
    if not raw_token:
        raise ApiHttpError(401, "Sign in to access your employer workspace.")

    payload = verify_local_session_token(raw_token)
    if not payload:
        raise ApiHttpError(401, "Invalid or expired local workspace session.")

    store = get_memory_store()
    emp_id = str(payload.get("employer_id", ""))
    emp = store.employers.get(emp_id)
    if not emp:
        raise ApiHttpError(401, "Workspace account no longer exists.")

    return AuthenticatedEmployer(
        id=emp["id"],
        actor_user_id=str(payload.get("actor_user_id") or emp["id"]),
        email=emp["email"],
        actor_email=str(payload.get("email") or emp["email"]),
        company_name=emp["company_name"],
        role=str(payload.get("role") or "owner"),
        plan_tier=emp["plan_tier"],
        max_screenings=int(emp["max_screenings"]),
        screenings_used=int(emp["screenings_used"]),
        calendly_url=emp.get("calendly_url"),
    )


def require_csrf_safe_mutation(
    request: Request,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
) -> AuthenticatedEmployer:
    assert_cookie_mutation_safe(
        request.headers.get("authorization"),
        request.headers.get("x-requested-with"),
        request.headers.get("origin"),
        request.headers.get("x-forwarded-host") or request.headers.get("host"),
    )
    return employer


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()
