from fastapi import APIRouter, HTTPException, status

from app.schemas.applications import LeaderboardResponse
from app.schemas.demo import DemoWorkspaceResponse
from app.services.demo_data import build_demo_workspace

router = APIRouter(tags=["demo"])


@router.get("/demo/workspace", response_model=DemoWorkspaceResponse)
async def get_demo_workspace() -> DemoWorkspaceResponse:
    """Return read-only synthetic Acme Cloud Systems workspace (no login required)."""
    return build_demo_workspace()


@router.get("/demo/jobs/{job_id}", response_model=LeaderboardResponse)
async def get_demo_job_leaderboard(job_id: str) -> LeaderboardResponse:
    """Return read-only leaderboard for a specific seeded demo job."""
    workspace = build_demo_workspace()
    leaderboard = workspace.leaderboards.get(job_id)
    if not leaderboard:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Demo job not found.",
        )
    return leaderboard
