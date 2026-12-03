from fastapi import APIRouter

from app.api.v1 import (
    analytics,
    applications,
    assessments,
    billing,
    demo,
    health,
    jobs,
    team,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(jobs.router)
api_router.include_router(applications.router)
api_router.include_router(assessments.router)
api_router.include_router(billing.router)
api_router.include_router(team.router)
api_router.include_router(analytics.router)
api_router.include_router(demo.router)
