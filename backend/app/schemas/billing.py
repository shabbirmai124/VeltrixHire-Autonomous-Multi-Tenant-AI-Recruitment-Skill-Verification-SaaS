from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field


PaymentMethod = Literal["bkash", "nagad", "bank_transfer", "stripe"]


class BillingStatusResponse(BaseModel):
    """Employer SaaS plan & quota summary."""

    company_name: str
    plan_tier: str
    active_jobs_count: int
    max_active_jobs: Optional[int]
    screenings_used: int
    max_screenings: Optional[int]
    stripe_payment_link: Optional[str] = None
    global_price_usd: int = 49
    local_price_bdt: int = 4999


class UpgradeRequestPayload(BaseModel):
    """Bangladesh bKash/Nagad/Bank manual onboarding request."""

    payment_method: PaymentMethod
    contact_phone: str = Field(min_length=6, max_length=32)
    transaction_reference: Optional[str] = Field(default=None, max_length=120)
    notes: Optional[str] = Field(default=None, max_length=500)


class UpgradeRequestResponse(BaseModel):
    """Confirmation of billing upgrade submission."""

    id: str
    payment_method: PaymentMethod
    status: str
    message: str
    created_at: datetime
