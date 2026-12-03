from fastapi import APIRouter

from app.api.application_routes import router as application_router
from app.api.assessment_routes import router as assessment_router
from app.api.auth_routes import router as auth_router
from app.api.dashboard_routes import router as dashboard_router
from app.api.job_routes import router as job_router

v1_router = APIRouter(prefix="/api/v1")
v1_router.include_router(dashboard_router)
v1_router.include_router(auth_router)
v1_router.include_router(job_router)
v1_router.include_router(application_router)
v1_router.include_router(assessment_router)
