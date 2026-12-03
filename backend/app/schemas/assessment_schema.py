from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


class TechnicalQuestionInternal(BaseModel):
    id: int
    question: str
    expected_concepts: list[str] = Field(default_factory=list)


class QuestionGenerationAIOutput(BaseModel):
    questions: list[TechnicalQuestionInternal] = Field(..., min_length=3, max_length=3)


class SanitizedQuestion(BaseModel):
    id: int
    question: str


class AssessmentLobbyResponse(BaseModel):
    application_id: str
    candidate_name: str
    job_title: str
    company_name: str
    status: str
    time_limit_seconds: int
    remaining_seconds: int
    assessment_started_at: str | None = None
    tab_switches: int = 0
    paste_burst_count: int = 0
    questions: list[SanitizedQuestion] = Field(default_factory=list)
    technical_score: float | None = None
    final_score: float | None = None


class AssessmentStartResponse(BaseModel):
    application_id: str
    status: str
    assessment_started_at: str
    time_limit_seconds: int
    remaining_seconds: int
    questions: list[SanitizedQuestion]


class TelemetryUpdateRequest(BaseModel):
    tab_switches: int = Field(default=0, ge=0)
    paste_burst_count: int = Field(default=0, ge=0)


class SandboxRunRequest(BaseModel):
    language: Literal["python", "typescript"] = "python"
    code: str = Field(..., min_length=1, max_length=8000)


class CodeExecutionResponse(BaseModel):
    language: str
    execution_mode: str
    syntax_valid: bool
    stdout: str
    stderr: str
    exit_code: int
    defined_symbols: list[str] = Field(default_factory=list)


class AnswerSubmissionItem(BaseModel):
    question_id: int
    answer: str = ""


class AssessmentSubmitRequest(BaseModel):
    answers: list[AnswerSubmissionItem] = Field(default_factory=list)
    tab_switches: int = Field(default=0, ge=0)
    paste_burst_count: int = Field(default=0, ge=0)
    sandbox_language: str = "python"
    sandbox_code: str | None = None
    sandbox_output: str | None = None


class QuestionGradeAIItem(BaseModel):
    question_id: int
    score: float = Field(ge=0.0, le=100.0)
    critique: str


class AssessmentGradeAIOutput(BaseModel):
    question_evaluations: list[QuestionGradeAIItem]
    technical_score: float = Field(ge=0.0, le=100.0)
    grading_feedback: str


class AssessmentSubmitResponse(BaseModel):
    application_id: str
    status: str
    technical_score: float
    final_score: float
    overtime_flagged: bool
    time_taken_seconds: int
    tab_switches: int
    paste_burst_count: int
    ai_latency_ms: int
    auto_booking_url: str | None = None
