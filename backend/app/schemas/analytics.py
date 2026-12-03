from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class AITraceItem(BaseModel):
    """Single logged AI execution step."""

    id: str
    operation: str
    model: str
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    estimated_cost_usd: float
    latency_ms: int
    status: str
    created_at: datetime


class ScoreBucket(BaseModel):
    """Histogram bucket for score distribution."""

    label: str
    count: int


class AnalyticsOverviewResponse(BaseModel):
    """Real-time hiring funnel & AI observability summary."""

    total_jobs: int
    active_jobs: int
    total_applicants: int
    passed_cv_gate: int
    completed_assessments: int
    shortlisted_count: int
    avg_match_score: float
    avg_technical_score: float
    avg_final_score: float
    avg_ai_latency_ms: int
    total_ai_tokens: int
    total_estimated_cost_usd: float
    score_distribution: list[ScoreBucket]
    recent_traces: list[AITraceItem]
    langfuse_enabled: bool
    e2b_enabled: bool
    observability_note: Optional[str] = None
