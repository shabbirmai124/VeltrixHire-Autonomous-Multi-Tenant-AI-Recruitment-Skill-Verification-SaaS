from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Literal

from fastapi import Header, HTTPException, status

from app.core.config import get_settings

WorkspaceRole = Literal["owner", "recruiter", "reviewer"]


@dataclass(slots=True)
class AuthenticatedEmployer:
    id: str
    actor_user_id: str
    actor_email: str
    role: WorkspaceRole
    email: str
    company_name: str
    plan_tier: str
    max_screenings: int
    screenings_used: int
    calendly_url: str | None = None


@lru_cache(maxsize=1)
def get_supabase_admin() -> Any | None:
    settings = get_settings()
    if not settings.supabase_configured:
        return None
    from supabase import create_client

    return create_client(settings.supabase_url.strip(), settings.supabase_service_role_key.strip())


def require_role(employer: AuthenticatedEmployer, *allowed: WorkspaceRole) -> None:
    if employer.role not in allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Action requires one of roles {list(allowed)}; your workspace role is '{employer.role}'.",
        )


def get_current_employer(
    authorization: str | None = Header(default=None),
) -> AuthenticatedEmployer:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer access token.",
        )

    token = authorization[7:].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty Bearer token.",
        )

    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sign in with Supabase configured to access employer routes.",
        )

    user_res = supabase.auth.get_user(token)
    user = getattr(user_res, "user", None)
    if not user or not getattr(user, "id", None):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Supabase session token.",
        )

    user_id = str(user.id)
    actor_email = str(getattr(user, "email", "") or "").strip().lower()
    metadata = getattr(user, "user_metadata", None) or {}
    fallback_company = str(metadata.get("company_name") or "My Company").strip()

    member_row: dict[str, Any] | None = None
    try:
        m_resp = (
            supabase.table("employer_members")
            .select("id, employer_id, user_id, email, role, status")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
        member_row = getattr(m_resp, "data", None)
        if not member_row and actor_email:
            e_resp = (
                supabase.table("employer_members")
                .select("id, employer_id, user_id, email, role, status")
                .eq("email", actor_email)
                .maybe_single()
                .execute()
            )
            member_row = getattr(e_resp, "data", None)
            if member_row:
                supabase.table("employer_members").update(
                    {"user_id": user_id, "status": "active"}
                ).eq("id", member_row["id"]).execute()
    except Exception:
        member_row = None

    workspace_id = str(member_row["employer_id"]) if member_row else user_id
    role: WorkspaceRole = (member_row.get("role") if member_row else None) or "owner"  # type: ignore[assignment]

    emp_resp = (
        supabase.table("employers")
        .select("id, company_name, email, plan_tier, max_screenings, screenings_used, calendly_url")
        .eq("id", workspace_id)
        .maybe_single()
        .execute()
    )
    emp_row = getattr(emp_resp, "data", None)

    if not emp_row:
        ins_resp = (
            supabase.table("employers")
            .insert(
                {
                    "id": user_id,
                    "company_name": fallback_company or "My Company",
                    "email": actor_email,
                    "plan_tier": "free_pilot",
                    "max_screenings": 15,
                    "screenings_used": 0,
                }
            )
            .execute()
        )
        data = getattr(ins_resp, "data", None) or []
        emp_row = data[0] if data else None
        workspace_id = user_id
        role = "owner"

    if not emp_row:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not resolve employer workspace.",
        )

    return AuthenticatedEmployer(
        id=str(emp_row["id"]),
        actor_user_id=user_id,
        actor_email=actor_email or str(emp_row.get("email") or ""),
        role=role,
        email=str(emp_row.get("email") or actor_email),
        company_name=str(emp_row.get("company_name") or fallback_company),
        plan_tier=str(emp_row.get("plan_tier") or "free_pilot"),
        max_screenings=int(emp_row.get("max_screenings") or 15),
        screenings_used=int(emp_row.get("screenings_used") or 0),
        calendly_url=emp_row.get("calendly_url"),
    )


def require_job_owner(supabase: Any, job_id: str, employer_id: str) -> dict[str, Any]:
    resp = supabase.table("jobs").select("*").eq("id", job_id).maybe_single().execute()
    job = getattr(resp, "data", None)
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    if str(job["employer_id"]) != employer_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this job.",
        )
    return job
