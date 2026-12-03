from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

WorkspaceRole = Literal["recruiter", "reviewer"]


class TeamMemberResponse(BaseModel):
    """Workspace member or invited collaborator."""

    id: str
    employer_id: str
    email: str
    role: str
    status: str
    created_at: datetime


class TeamInviteRequest(BaseModel):
    """Invite teammate with RBAC role."""

    email: str = Field(min_length=5, max_length=180)
    role: WorkspaceRole = "reviewer"


class WorkspaceSettingsResponse(BaseModel):
    """Workspace settings including auto-interview booking link."""

    id: str
    company_name: str
    email: str
    role: str
    plan_tier: str
    calendly_url: Optional[str] = None


class WorkspaceSettingsUpdateRequest(BaseModel):
    """Update workspace company name or auto-booking URL."""

    company_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    calendly_url: Optional[str] = Field(default=None, max_length=300)


class ApplicationNoteRequest(BaseModel):
    """Collaborative hiring note attached to a candidate."""

    note: str = Field(min_length=2, max_length=2000)


class ApplicationNoteResponse(BaseModel):
    """Persisted collaborative hiring note."""

    id: str
    application_id: str
    author_email: str
    note: str
    created_at: datetime
