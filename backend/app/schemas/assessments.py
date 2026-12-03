from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class TechnicalQuestionInternal(BaseModel):
    """Internal question definition including expected rubric concepts (never sent to candidate)."""

    id: int = Field(ge=1, le=3)
    question: str = Field(min_length=15)
    expected_concepts: list[str] = Field(min_length=2, max_length=6)


class GeneratedAssessmentAI(BaseModel):
    """Structured 3-question test returned by Gemini."""

    questions: list[TechnicalQuestionInternal] = Field(min_length=3, max_length=3)


class SanitizedQuestion(BaseModel):
    """Candidate-safe question payload stripped of expected_concepts and rubrics."""

    id: int
    question: str


class AssessmentLobbyResponse(BaseModel):
    """Lobby and resume state for /assessment/[id]."""

    application_id: str
    candidate_name: str
    job_title: str
    company_name: str
    status: str
    time_limit_seconds: int
    remaining_seconds: int
    assessment_started_at: Optional[datetime] = None
    tab_switches: int = 0
    paste_burst_count: int = 0
    questions: list[SanitizedQuestion] = Field(default_factory=list)
    technical_score: Optional[float] = None
    final_score: Optional[float] = None


class AssessmentStartResponse(BaseModel):
    """Returned when candidate starts or resumes the timed test."""

    application_id: str
    status: str
    assessment_started_at: datetime
    time_limit_seconds: int
    remaining_seconds: int
    questions: list[SanitizedQuestion]


class TelemetryRequest(BaseModel):
    """Anti-cheat focus loss and paste-burst counter update."""

    tab_switches: int = Field(default=0, ge=0, le=500)
    paste_burst_count: int = Field(default=0, ge=0, le=500)


class AnswerSubmissionItem(BaseModel):
    """Single written answer from candidate."""

    question_id: int = Field(ge=1, le=3)
    answer: str = Field(default="", max_length=8000)


class CodeExecutionRequest(BaseModel):
    """Candidate sandbox code execution payload."""

    language: str = Field(default="python")
    code: str = Field(min_length=1, max_length=8000)


class CodeExecutionResponse(BaseModel):
    """Sandboxed execution / syntax verification result."""

    language: str
    execution_mode: str
    syntax_valid: bool
    stdout: str
    stderr: str
    exit_code: int
    defined_symbols: list[str] = Field(default_factory=list)


class SubmitAssessmentRequest(BaseModel):
    """Final submission payload for assessment grading."""

    answers: list[AnswerSubmissionItem] = Field(min_length=1, max_length=3)
    tab_switches: int = Field(default=0, ge=0, le=500)
    paste_burst_count: int = Field(default=0, ge=0, le=500)
    sandbox_language: Optional[str] = Field(default="python")
    sandbox_code: Optional[str] = Field(default=None, max_length=8000)
    sandbox_output: Optional[str] = Field(default=None, max_length=4000)


class QuestionEvaluationAI(BaseModel):
    """Per-question grade returned by Gemini Senior Principal Engineer grader."""

    question_id: int
    score: float = Field(ge=0.0, le=100.0)
    critique: str = Field(description="Specific technical feedback citing accuracy and edge cases")


class AssessmentGradeAI(BaseModel):
    """Overall technical grading result returned by Gemini."""

    question_evaluations: list[QuestionEvaluationAI] = Field(min_length=1, max_length=3)
    technical_score: float = Field(ge=0.0, le=100.0)
    grading_feedback: str = Field(
        description="Executive engineering critique summarizing technical depth and gaps"
    )


class AssessmentSubmitResponse(BaseModel):
    """Confirmation returned to candidate after submission & grading."""

    application_id: str
    status: str
    technical_score: float
    final_score: float
    overtime_flagged: bool
    time_taken_seconds: int
    tab_switches: int
    paste_burst_count: int
    ai_latency_ms: int
    auto_booking_url: Optional[str] = None
