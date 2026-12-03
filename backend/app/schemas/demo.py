from pydantic import BaseModel

from app.schemas.applications import LeaderboardResponse
from app.schemas.jobs import EmployerJobResponse


class DemoWorkspaceResponse(BaseModel):
    """Read-only interactive demo workspace for unauthenticated visitors."""

    company_name: str
    plan_tier: str
    read_only: bool = True
    jobs: list[EmployerJobResponse]
    leaderboards: dict[str, LeaderboardResponse]
