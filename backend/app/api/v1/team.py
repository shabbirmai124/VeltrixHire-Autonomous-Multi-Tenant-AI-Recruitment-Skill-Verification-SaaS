from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client

from app.core.auth import AuthenticatedEmployer, get_current_employer, require_roles
from app.core.clients import get_supabase_admin_client
from app.schemas.team import (
    TeamInviteRequest,
    TeamMemberResponse,
    WorkspaceSettingsResponse,
    WorkspaceSettingsUpdateRequest,
)

router = APIRouter(tags=["team"])


@router.get("/team/settings", response_model=WorkspaceSettingsResponse)
async def get_workspace_settings(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
) -> WorkspaceSettingsResponse:
    """Return workspace branding, auto-booking calendar URL, and current actor role."""
    return WorkspaceSettingsResponse(
        id=employer.id,
        company_name=employer.company_name,
        email=employer.email,
        role=employer.role,
        plan_tier=employer.plan_tier,
        calendly_url=employer.calendly_url,
    )


@router.patch("/team/settings", response_model=WorkspaceSettingsResponse)
async def update_workspace_settings(
    payload: WorkspaceSettingsUpdateRequest,
    employer: AuthenticatedEmployer = Depends(require_roles("owner")),
    supabase: Client = Depends(get_supabase_admin_client),
) -> WorkspaceSettingsResponse:
    """Allow workspace owner to update company name and auto-booking Calendly URL."""
    updates: dict = {}
    if payload.company_name is not None:
        updates["company_name"] = payload.company_name.strip()
    if payload.calendly_url is not None:
        updates["calendly_url"] = payload.calendly_url.strip() or None

    next_company = employer.company_name
    next_calendly = employer.calendly_url
    if updates:
        res = (
            supabase.table("employers")
            .update(updates)
            .eq("id", employer.id)
            .execute()
        )
        if res.data:
            next_company = str(res.data[0].get("company_name") or next_company)
            next_calendly = res.data[0].get("calendly_url")

    return WorkspaceSettingsResponse(
        id=employer.id,
        company_name=next_company,
        email=employer.email,
        role=employer.role,
        plan_tier=employer.plan_tier,
        calendly_url=next_calendly,
    )


@router.get("/team/members", response_model=list[TeamMemberResponse])
async def list_team_members(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> list[TeamMemberResponse]:
    """List invited and active RBAC members for the employer workspace."""
    res = (
        supabase.table("employer_members")
        .select("id, employer_id, email, role, status, created_at")
        .eq("employer_id", employer.id)
        .order("created_at", desc=False)
        .execute()
    )
    return [
        TeamMemberResponse(
            id=str(row["id"]),
            employer_id=str(row["employer_id"]),
            email=str(row["email"]),
            role=str(row["role"]),
            status=str(row["status"]),
            created_at=row["created_at"],
        )
        for row in (res.data or [])
    ]


@router.post(
    "/team/invite",
    response_model=TeamMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
async def invite_team_member(
    payload: TeamInviteRequest,
    employer: AuthenticatedEmployer = Depends(require_roles("owner")),
    supabase: Client = Depends(get_supabase_admin_client),
) -> TeamMemberResponse:
    """Invite a recruiter or reviewer collaborator into this tenant workspace."""
    email = payload.email.strip().lower()
    if "@" not in email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a valid teammate email address.",
        )
    if email == employer.email.lower():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You are already the owner of this workspace.",
        )

    existing = (
        supabase.table("employer_members")
        .select("id")
        .eq("employer_id", employer.id)
        .eq("email", email)
        .maybe_single()
        .execute()
    )
    if existing and existing.data:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This teammate is already invited to your workspace.",
        )

    res = (
        supabase.table("employer_members")
        .insert(
            {
                "employer_id": employer.id,
                "email": email,
                "role": payload.role,
                "status": "invited",
            }
        )
        .execute()
    )
    row = res.data[0]
    return TeamMemberResponse(
        id=str(row["id"]),
        employer_id=str(row["employer_id"]),
        email=str(row["email"]),
        role=str(row["role"]),
        status=str(row["status"]),
        created_at=row["created_at"],
    )


@router.delete("/team/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_team_member(
    member_id: str,
    employer: AuthenticatedEmployer = Depends(require_roles("owner")),
    supabase: Client = Depends(get_supabase_admin_client),
) -> None:
    """Remove a teammate from the employer workspace (owner only)."""
    existing = (
        supabase.table("employer_members")
        .select("id, employer_id")
        .eq("id", member_id)
        .maybe_single()
        .execute()
    )
    row = existing.data if existing else None
    if not row or str(row["employer_id"]) != employer.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace member not found.",
        )

    supabase.table("employer_members").delete().eq("id", member_id).execute()
