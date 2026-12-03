from __future__ import annotations

from pydantic import BaseModel, Field


class JobPolishRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    experience_level: str = Field(default="Mid-Senior", max_length=60)
    required_skills: list[str] = Field(default_factory=list)
    rough_bullets: str = Field(..., min_length=10, max_length=4000)


class JobPolishAIOutput(BaseModel):
    polished_description: str
    suggested_skills: list[str] = Field(default_factory=list)


class JobPolishResponse(BaseModel):
    polished_description: str
    suggested_skills: list[str]
    ai_latency_ms: int


class JobCreateRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=160)
    department: str = Field(default="Engineering", max_length=100)
    experience_level: str = Field(default="Mid-Senior", max_length=60)
    location: str = Field(default="Remote", max_length=120)
    salary_range: str | None = Field(default=None, max_length=120)
    employment_type: str = Field(default="Full-time", max_length=60)
    calendly_url: str | None = Field(default=None, max_length=500)
    description: str = Field(..., min_length=30, max_length=12000)
    required_skills: list[str] = Field(..., min_length=1)


class JobUpdateRequest(BaseModel):
    is_active: bool | None = None
    title: str | None = Field(default=None, min_length=2, max_length=160)
    location: str | None = Field(default=None, max_length=120)
    salary_range: str | None = Field(default=None, max_length=120)
    calendly_url: str | None = Field(default=None, max_length=500)


class PublicJobResponse(BaseModel):
    id: str
    company_name: str
    title: str
    department: str
    experience_level: str
    location: str
    salary_range: str | None = None
    employment_type: str
    description: str
    required_skills: list[str]
    is_active: bool
    created_at: str


class EmployerJobResponse(PublicJobResponse):
    employer_id: str
    calendly_url: str | None = None
    applicant_count: int = 0
    qualified_count: int = 0
