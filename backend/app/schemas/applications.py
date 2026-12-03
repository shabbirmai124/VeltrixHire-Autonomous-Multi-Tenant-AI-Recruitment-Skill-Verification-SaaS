from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field



ApplicationStage = Literal[
    "Applied", "Testing", "Completed", "Shortlisted", "Rejected"
]


class ResumeEvaluationAI(BaseModel):
    """Strict Pydantic schema enforced on Gemini CV parsing & evaluation."""

    full_name: str = Field(description="Candidate full name extracted from CV")
    email: str = Field(description="Candidate email extracted from CV if present, else empty string")
    years_of_experience: float = Field(ge=0.0, le=60.0)
    core_skills: list[str] = Field(
        description="Up to 15 verified technical skills found in projects or roles"
    )
    strongest_project: str = Field(
        description="Single strongest technical project or achievement from the CV in 1-2 sentences"
    )
    education: str = Field(
        description="Highest degree/institution summary or 'Not specified'"
    )
    rubric_score: float = Field(
        ge=0.0,
        le=100.0,
        description="Strict 0-100 engineering fit score evaluating real project complexity vs job description",
    )
    matched_strengths: list[str] = Field(
        min_length=1,
        max_length=3,
        description="Top 3 concrete strengths aligned with the job requirements",
    )
    missing_gaps: list[str] = Field(
        min_length=1,
        max_length=2,
        description="Top 2 missing skills or experience gaps",
    )
    reasoning_summary: str = Field(
        description="Concise 2-sentence hiring manager rationale"
    )


class ApplicationApplyResponse(BaseModel):
    """Response returned to candidate immediately after PDF ingestion & scoring."""

    application_id: str
    job_id: str
    candidate_name: str
    stage: ApplicationStage
    match_score: float
    semantic_similarity: float
    rubric_score: float
    matched_strengths: list[str]
    missing_gaps: list[str]
    qualified_for_assessment: bool
    assessment_url: Optional[str] = None
    ai_latency_ms: int


class QuestionEvaluationSummary(BaseModel):
    """Per-question evaluation shown in Employer slide-over drawer."""

    question_id: int
    question: str
    answer: str
    score: float
    critique: str


class LeaderboardCandidate(BaseModel):
    """Ranked candidate record returned to the Employer Leaderboard."""

    id: str
    candidate_name: str
    candidate_email: str
    linkedin_github_url: Optional[str] = None
    years_of_experience: float
    strongest_project: Optional[str] = None
    education: Optional[str] = None
    extracted_skills: list[str]
    semantic_similarity: float
    rubric_score: float
    match_score: float
    technical_score: float
    final_score: float
    matched_strengths: list[str]
    missing_gaps: list[str]
    ai_reasoning_summary: Optional[str] = None
    ai_latency_ms: int = 0
    stage: ApplicationStage
    has_resume_pdf: bool = False
    assessment_status: Optional[str] = None
    tab_switches: int = 0
    paste_burst_count: int = 0
    overtime_flagged: bool = False
    time_taken_seconds: Optional[int] = None
    grading_feedback: Optional[str] = None
    question_evaluations: list[QuestionEvaluationSummary] = Field(default_factory=list)
    created_at: datetime


class LeaderboardSummary(BaseModel):
    """Aggregate KPIs for a job pipeline."""

    total_applied: int
    passed_cv_gate: int
    completed_verification: int
    shortlisted_count: int
    avg_final_score: float


class LeaderboardResponse(BaseModel):
    """Full job leaderboard response."""

    job_id: str
    job_title: str
    company_name: str
    summary: LeaderboardSummary
    candidates: list[LeaderboardCandidate]


class StageUpdateRequest(BaseModel):
    """Employer pipeline transition request."""

    stage: ApplicationStage


class StageUpdateResponse(BaseModel):
    """Updated stage confirmation."""

    application_id: str
    stage: ApplicationStage


class SignedUrlResponse(BaseModel):
    """Short-lived private signed URL for candidate PDF download."""

    signed_url: str
    expires_in_seconds: int

