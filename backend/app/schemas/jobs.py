from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


class JobPolishRequest(BaseModel):
    """Input bullets for Gemini AI job description writer."""

    title: str = Field(min_length=2, max_length=160)
    experience_level: str = Field(default="Mid-Senior", max_length=80)
    required_skills: list[str] = Field(default_factory=list, max_length=20)
    rough_bullets: str = Field(min_length=10, max_length=3000)


class JobPolishAI(BaseModel):
    """Structured AI response for polished job post."""

    polished_description: str = Field(
        description="Well-structured, concise role overview, responsibilities, and qualifications in markdown-free plain paragraphs and bullet points."
    )
    suggested_skills: list[str] = Field(
        description="Up to 8 normalized technical skill tags extracted or refined from the prompt."
    )


class JobPolishResponse(BaseModel):
    """Response returned by POST /api/v1/jobs/polish."""

    polished_description: str
    suggested_skills: list[str]
    ai_latency_ms: int


class JobCreateRequest(BaseModel):
    """Create job payload (employer_id is never accepted from client body)."""

    title: str = Field(min_length=2, max_length=160)
    department: str = Field(default="Engineering", max_length=80)
    experience_level: str = Field(default="Mid-Senior", max_length=80)
    location: str = Field(default="Remote", max_length=120)
    salary_range: Optional[str] = Field(default=None, max_length=120)
    employment_type: str = Field(default="Full-time", max_length=60)
    calendly_url: Optional[str] = Field(default=None, max_length=300)
    description: str = Field(min_length=30, max_length=12000)
    required_skills: list[str] = Field(min_length=1, max_length=25)


class JobUpdateRequest(BaseModel):
    """Toggle or update employer job metadata."""

    is_active: Optional[bool] = None
    title: Optional[str] = Field(default=None, min_length=2, max_length=160)
    location: Optional[str] = Field(default=None, max_length=120)
    salary_range: Optional[str] = Field(default=None, max_length=120)
    calendly_url: Optional[str] = Field(default=None, max_length=300)


class EmployerJobResponse(BaseModel):
    """Job summary shown in the Employer Dashboard."""

    id: str
    employer_id: str
    company_name: str
    title: str
    department: str
    experience_level: str
    location: str
    salary_range: Optional[str] = None
    employment_type: str
    calendly_url: Optional[str] = None
    description: str
    required_skills: list[str]
    is_active: bool
    applicant_count: int = 0
    qualified_count: int = 0
    created_at: datetime


class SemanticSearchRequest(BaseModel):
    """Natural language semantic search across a job's candidate vector embeddings."""

    query: str = Field(min_length=3, max_length=400)
    limit: int = Field(default=10, ge=1, le=50)


class SemanticSearchMatch(BaseModel):
    """Candidate match returned by semantic vector search."""

    application_id: str
    candidate_name: str
    candidate_email: str
    stage: str
    query_similarity: float
    match_score: float
    technical_score: float
    final_score: float


class PublicJobResponse(BaseModel):
    """Sanitized public job listing accessible without authentication."""

    id: str
    company_name: str
    title: str
    department: str
    experience_level: str
    location: str
    salary_range: Optional[str] = None
    employment_type: str
    description: str
    required_skills: list[str]
    is_active: bool
    created_at: datetime
