from __future__ import annotations

from app.services.demo_data import DEMO_EMPLOYER_ID, build_demo_seed_payload
from app.services.store import get_memory_store, get_supabase_admin_client


def seed_workspace() -> dict[str, int | str]:
    payload = build_demo_seed_payload()
    supabase = get_supabase_admin_client()
    if supabase is None:
        store = get_memory_store()
        return {
            "mode": "local_memory",
            "employer_id": DEMO_EMPLOYER_ID,
            "jobs": len(store.jobs),
            "applications": len(store.applications),
            "assessments": len(store.assessments),
        }

    supabase.table("employers").upsert(payload["employer"], on_conflict="id").execute()
    for job in payload["jobs"]:
        supabase.table("jobs").upsert(job, on_conflict="id").execute()
    for app in payload["applications"].values():
        supabase.table("applications").upsert(app, on_conflict="id").execute()
    for assess in payload["assessments"].values():
        supabase.table("assessments").upsert(
            assess, on_conflict="application_id"
        ).execute()

    return {
        "mode": "supabase_postgres",
        "employer_id": DEMO_EMPLOYER_ID,
        "jobs": len(payload["jobs"]),
        "applications": len(payload["applications"]),
        "assessments": len(payload["assessments"]),
    }


if __name__ == "__main__":
    summary = seed_workspace()
    print(f"VeltrixHire seed completed: {summary}")
