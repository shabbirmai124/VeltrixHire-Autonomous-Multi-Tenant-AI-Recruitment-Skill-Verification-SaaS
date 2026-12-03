from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field

from app.core.security import (
    AuthenticatedEmployer,
    get_current_employer,
    get_supabase_admin,
    require_role,
)

router = APIRouter(prefix="/team", tags=["team-auth"])


class WorkspaceSettingsUpdate(BaseModel):
    company_name: str | None = Field(default=None, min_length=2, max_length=120)
    calendly_url: str | None = Field(default=None, max_length=500)


class TeamInviteRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    role: Literal["recruiter", "reviewer"] = "reviewer"


@router.get("/settings")
def get_team_settings(employer: AuthenticatedEmployer = Depends(get_current_employer)):
    return {
        "id": employer.id,
        "company_name": employer.company_name,
        "email": employer.email,
        "role": employer.role,
        "plan_tier": employer.plan_tier,
        "calendly_url": employer.calendly_url,
    }


@router.patch("/settings")
def update_team_settings(
    payload: WorkspaceSettingsUpdate,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    require_role(employer, "owner")
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    updates: dict[str, object] = {}
    if payload.company_name is not None and payload.company_name.strip():
        updates["company_name"] = payload.company_name.strip()
    if payload.calendly_url is not None:
        updates["calendly_url"] = payload.calendly_url.strip() or None

    if updates:
        supabase.table("employers").update(updates).eq("id", employer.id).execute()

    return {
        "id": employer.id,
        "company_name": str(updates.get("company_name", employer.company_name)),
        "email": employer.email,
        "role": employer.role,
        "plan_tier": employer.plan_tier,
        "calendly_url": updates.get("calendly_url", employer.calendly_url),
    }


@router.get("/members")
def list_team_members(employer: AuthenticatedEmployer = Depends(get_current_employer)):
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    rows = (
        supabase.table("employer_members")
        .select("id, employer_id, email, role, status, created_at")
        .eq("employer_id", employer.id)
        .order("created_at", desc=False)
        .execute()
        .data
        or []
    )
    return [
        {
            "id": str(r["id"]),
            "employer_id": str(r["employer_id"]),
            "email": str(r["email"]),
            "role": str(r["role"]),
            "status": str(r["status"]),
            "created_at": str(r["created_at"]),
        }
        for r in rows
    ]


@router.post("/invite", status_code=status.HTTP_201_CREATED)
def invite_team_member(
    payload: TeamInviteRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    require_role(employer, "owner")
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    email = payload.email.strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter a valid work email.")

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
    rows = res.data or []
    if not rows:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This email is already invited.")

    r = rows[0]
    return {
        "id": str(r.get("id", uuid.uuid4())),
        "employer_id": str(r["employer_id"]),
        "email": str(r["email"]),
        "role": str(r["role"]),
        "status": str(r["status"]),
        "created_at": str(r.get("created_at") or datetime.now(timezone.utc).isoformat()),
    }


@router.delete("/members/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_team_member(
    member_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    require_role(employer, "owner")
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    supabase.table("employer_members").delete().eq("id", member_id).eq(
        "employer_id", employer.id
    ).execute()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
