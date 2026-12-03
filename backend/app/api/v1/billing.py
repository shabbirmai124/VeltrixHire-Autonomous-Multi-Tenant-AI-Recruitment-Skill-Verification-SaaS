from fastapi import APIRouter, Depends, status
from supabase import Client

from app.core.auth import AuthenticatedEmployer, get_current_employer, require_roles
from app.core.clients import get_supabase_admin_client
from app.core.config import get_settings
from app.schemas.billing import (
    BillingStatusResponse,
    UpgradeRequestPayload,
    UpgradeRequestResponse,
)

router = APIRouter(tags=["billing"])
settings = get_settings()


@router.get("/billing/status", response_model=BillingStatusResponse)
async def get_billing_status(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> BillingStatusResponse:
    """Return current plan tier, active job usage, and AI screening quotas."""
    active_res = (
        supabase.table("jobs")
        .select("id")
        .eq("employer_id", employer.id)
        .eq("is_active", True)
        .execute()
    )
    active_count = len(active_res.data or [])
    is_pro = employer.plan_tier == "pro_monthly"

    return BillingStatusResponse(
        company_name=employer.company_name,
        plan_tier=employer.plan_tier,
        active_jobs_count=active_count,
        max_active_jobs=None if is_pro else 1,
        screenings_used=employer.screenings_used,
        max_screenings=None if is_pro else employer.max_screenings,
        stripe_payment_link=settings.stripe_payment_link.strip() or None,
    )


@router.post(
    "/billing/upgrade-request",
    response_model=UpgradeRequestResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_upgrade_request(
    payload: UpgradeRequestPayload,
    employer: AuthenticatedEmployer = Depends(require_roles("owner")),
    supabase: Client = Depends(get_supabase_admin_client),
) -> UpgradeRequestResponse:
    """Submit a local Bangladesh bKash/Nagad/Bank or Stripe onboarding upgrade request."""
    res = (
        supabase.table("billing_requests")
        .insert(
            {
                "employer_id": employer.id,
                "payment_method": payload.payment_method,
                "contact_phone": payload.contact_phone.strip(),
                "transaction_reference": payload.transaction_reference.strip()
                if payload.transaction_reference
                else None,
                "notes": payload.notes.strip() if payload.notes else None,
                "status": "pending",
            }
        )
        .execute()
    )
    row = res.data[0]
    return UpgradeRequestResponse(
        id=str(row["id"]),
        payment_method=row["payment_method"],
        status=str(row["status"]),
        message=(
            "Upgrade request received. Our onboarding team will verify and unlock "
            "Veltrix Pro unlimited quotas shortly."
        ),
        created_at=row["created_at"],
    )
