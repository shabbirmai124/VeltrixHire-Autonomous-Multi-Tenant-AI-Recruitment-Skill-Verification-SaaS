from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

ApplicationStage = Literal["Applied", "Testing", "Completed", "Shortlisted", "Rejected"]


class ResumeEvaluationAIOutput(BaseModel):
    full_name: str
    email: str = ""
    years_of_experience: float = Field(ge=0.0, le=60.0)
    core_skills: list[str] = Field(default_factory=list)
    strongest_project: str
    education: str = "Not specified"
    rubric_score: float = Field(ge=0.0, le=100.0)
    matched_strengths: list[str] = Field(default_factory=list)
    missing_gaps: list[str] = Field(default_factory=list)
    reasoning_summary: str


class ApplicationApplyResponse(BaseModel):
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
    assessment_url: str | None = None
    ai_latency_ms: int


class QuestionEvaluationItem(BaseModel):
    question_id: int
    question: str
    answer: str
    score: float
    critique: str


class LeaderboardCandidate(BaseModel):
    id: str
    candidate_name: str
    candidate_email: str
    linkedin_github_url: str | None = None
    years_of_experience: float = 0.0
    strongest_project: str | None = None
    education: str | None = None
    extracted_skills: list[str] = Field(default_factory=list)
    semantic_similarity: float = 0.0
    rubric_score: float = 0.0
    match_score: float = 0.0
    technical_score: float = 0.0
    final_score: float = 0.0
    matched_strengths: list[str] = Field(default_factory=list)
    missing_gaps: list[str] = Field(default_factory=list)
    ai_reasoning_summary: str | None = None
    ai_latency_ms: int = 0
    stage: ApplicationStage
    has_resume_pdf: bool = False
    assessment_status: str | None = None
    tab_switches: int = 0
    paste_burst_count: int = 0
    overtime_flagged: bool = False
    time_taken_seconds: int | None = None
    grading_feedback: str | None = None
    question_evaluations: list[QuestionEvaluationItem] = Field(default_factory=list)
    created_at: str


class LeaderboardSummary(BaseModel):
    total_applied: int
    passed_cv_gate: int
    completed_verification: int
    shortlisted_count: int
    avg_final_score: float


class LeaderboardResponse(BaseModel):
    job_id: str
    job_title: str
    company_name: str
    summary: LeaderboardSummary
    candidates: list[LeaderboardCandidate]


class StageUpdateRequest(BaseModel):
    stage: ApplicationStage


class ApplicationNoteRequest(BaseModel):
    note: str = Field(..., min_length=2, max_length=4000)


class ApplicationNoteResponse(BaseModel):
    id: str
    application_id: str
    author_email: str
    note: str
    created_at: str


class SemanticSearchRequest(BaseModel):
    query: str = Field(..., min_length=3, max_length=500)
    limit: int = Field(default=10, ge=1, le=50)


class SemanticSearchMatch(BaseModel):
    application_id: str
    candidate_name: str
    candidate_email: str
    stage: ApplicationStage
    query_similarity: float
    match_score: float
    technical_score: float
    final_score: float
