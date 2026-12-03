from dataclasses import dataclass
from typing import Callable

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from supabase import Client

from app.core.clients import get_supabase_admin_client

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedEmployer:
    """Verified multi-tenant employer context derived strictly from Supabase JWT."""

    id: str  # Workspace owner employer_id
    actor_user_id: str  # Authenticated user's own auth.users.id
    actor_email: str
    role: str  # 'owner' | 'recruiter' | 'reviewer'
    email: str  # Workspace email
    company_name: str
    plan_tier: str
    max_screenings: int
    screenings_used: int
    calendly_url: str | None = None


async def get_current_employer(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    supabase: Client = Depends(get_supabase_admin_client),
) -> AuthenticatedEmployer:
    """Verify Bearer Supabase JWT and resolve workspace + RBAC role."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Provide a valid Bearer access token.",
        )

    token = credentials.credentials.strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Empty Bearer token.",
        )

    try:
        user_response = supabase.auth.get_user(token)
        user = getattr(user_response, "user", None)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Supabase session token.",
        ) from exc

    if not user or not getattr(user, "id", None):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Supabase user session.",
        )

    user_id = str(user.id)
    actor_email = (getattr(user, "email", "") or "").strip().lower()
    metadata = getattr(user, "user_metadata", None) or {}
    fallback_company = str(metadata.get("company_name") or "My Company").strip()

    # Check if user belongs to an invited/active workspace membership first
    member_row = None
    try:
        m_res = (
            supabase.table("employer_members")
            .select("id, employer_id, user_id, email, role, status")
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
        member_row = m_res.data if m_res else None
        if not member_row and actor_email:
            email_res = (
                supabase.table("employer_members")
                .select("id, employer_id, user_id, email, role, status")
                .eq("email", actor_email)
                .maybe_single()
                .execute()
            )
            member_row = email_res.data if email_res else None
            if member_row:
                supabase.table("employer_members").update(
                    {"user_id": user_id, "status": "active"}
                ).eq("id", member_row["id"]).execute()
    except Exception:
        member_row = None

    workspace_id = str(member_row["employer_id"]) if member_row else user_id
    role = str(member_row["role"]) if member_row else "owner"

    employer_res = (
        supabase.table("employers")
        .select(
            "id, company_name, email, plan_tier, max_screenings, screenings_used, calendly_url"
        )
        .eq("id", workspace_id)
        .maybe_single()
        .execute()
    )
    row = employer_res.data if employer_res else None

    if not row:
        inserted = (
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
        row = inserted.data[0]
        workspace_id = str(row["id"])
        role = "owner"

    return AuthenticatedEmployer(
        id=str(row["id"]),
        actor_user_id=user_id,
        actor_email=actor_email or str(row.get("email") or ""),
        role=role,
        email=str(row.get("email") or actor_email),
        company_name=str(row.get("company_name") or fallback_company),
        plan_tier=str(row.get("plan_tier") or "free_pilot"),
        max_screenings=int(row.get("max_screenings") or 15),
        screenings_used=int(row.get("screenings_used") or 0),
        calendly_url=row.get("calendly_url"),
    )


def require_roles(*allowed_roles: str) -> Callable:
    """FastAPI dependency enforcing RBAC workspace permissions."""

    async def checker(
        employer: AuthenticatedEmployer = Depends(get_current_employer),
    ) -> AuthenticatedEmployer:
        if employer.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Action requires one of roles {list(allowed_roles)}; "
                    f"your workspace role is '{employer.role}'."
                ),
            )
        return employer

    return checker


def require_job_owner(supabase: Client, job_id: str, employer_id: str) -> dict:
    """Fetch a job and enforce multi-tenant workspace ownership."""
    res = supabase.table("jobs").select("*").eq("id", job_id).maybe_single().execute()
    job = res.data if res else None
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found.",
        )
    if str(job.get("employer_id")) != employer_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this job.",
        )
    return job
