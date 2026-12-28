from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, SecretStr

ApplicationStage = Literal[
    "Applied", "Testing", "Completed", "Shortlisted", "Rejected"
]
WorkspaceRole = Literal["owner", "recruiter", "reviewer"]


class JobPolishRequest(BaseModel):
    title: str = Field(..., min_length=2)
    experience_level: str = "Mid-Senior"
    required_skills: list[str] = Field(default_factory=list)
    rough_bullets: str = Field(..., min_length=10)


class JobPolishResponse(BaseModel):
    polished_description: str
    suggested_skills: list[str]
    ai_latency_ms: int


class JobCreateRequest(BaseModel):
    title: str = Field(..., min_length=2)
    department: str = "Engineering"
    experience_level: str = "Mid-Senior"
    location: str = "Remote"
    salary_range: str | None = None
    employment_type: str = "Full-time"
    calendly_url: str | None = None
    description: str = Field(..., min_length=30)
    required_skills: list[str] = Field(default_factory=list)
    pass_threshold: int = Field(default=70, ge=50, le=90)
    assessment_minutes: int = Field(default=12, ge=5, le=30)


class JobUpdateRequest(BaseModel):
    is_active: bool | None = None
    title: str | None = None
    department: str | None = None
    experience_level: str | None = None
    location: str | None = None
    salary_range: str | None = None
    employment_type: str | None = None
    calendly_url: str | None = None
    description: str | None = None
    required_skills: list[str] | None = None
    pass_threshold: int | None = None
    assessment_minutes: int | None = None


class StageUpdateRequest(BaseModel):
    stage: str


class BulkStageUpdateRequest(BaseModel):
    application_ids: list[str]
    stage: str


class NoteCreateRequest(BaseModel):
    note: str = Field(..., min_length=2)


class SemanticSearchRequest(BaseModel):
    query: str = Field(..., min_length=3)
    limit: int = Field(default=10, ge=1, le=50)


class TelemetryRequest(BaseModel):
    tab_switches: int = Field(default=0, ge=0)
    paste_burst_count: int = Field(default=0, ge=0)


class CodeRunRequest(BaseModel):
    language: str = "python"
    code: str


class AnswerSubmissionItem(BaseModel):
    question_id: int
    answer: str = ""


class AssessmentSubmitRequest(BaseModel):
    answers: list[AnswerSubmissionItem] = Field(default_factory=list)
    tab_switches: int = Field(default=0, ge=0)
    paste_burst_count: int = Field(default=0, ge=0)
    sandbox_language: str | None = None
    sandbox_code: str | None = None
    sandbox_output: str | None = None


class TeamInviteRequest(BaseModel):
    email: str
    role: Literal["recruiter", "reviewer"] = "reviewer"


class TeamRoleUpdateRequest(BaseModel):
    role: str


class WorkspaceSettingsUpdateRequest(BaseModel):
    company_name: str | None = None
    calendly_url: str | None = None


class BillingUpgradeRequest(BaseModel):
    payment_method: str = "bkash"
    contact_phone: str
    transaction_reference: str | None = None
    notes: str | None = None


class LocalAuthRequest(BaseModel):
    action: Literal["login", "signup", "demo", "logout"]
    email: str | None = None
    password: SecretStr | None = None
    company_name: str | None = None
    companyName: str | None = None
