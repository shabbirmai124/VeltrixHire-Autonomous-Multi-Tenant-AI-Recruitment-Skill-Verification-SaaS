"""Team records for the Supabase API. Local demos keep using the memory store."""

from typing import Any

from app.core.security import ApiHttpError
from app.services.store import get_supabase_admin_client

_COLUMNS = ("id", "employer_id", "email", "role", "status", "created_at")


def _table(name: str) -> Any:
    client = get_supabase_admin_client()
    if client is None:
        raise ApiHttpError(503, "Team service unavailable.")
    return client.table(name)


def _execute(query: Any) -> list[dict[str, Any]]:
    try:
        rows = query.execute().data
    except Exception as exc:  # noqa: BLE001 - keep database diagnostics private.
        if getattr(exc, "code", None) == "23505":
            raise ApiHttpError(409, "This email is already on the team.") from None
        raise ApiHttpError(503, "Team service unavailable.") from None
    if not isinstance(rows, list):
        raise ApiHttpError(503, "Team service unavailable.")
    return [{key: row[key] for key in _COLUMNS} for row in rows]


def list_members(workspace_id: str) -> list[dict[str, Any]]:
    return _execute(
        _table("employer_members")
        .select(",".join(_COLUMNS))
        .eq("employer_id", workspace_id)
        .order("created_at")
    )


def invite(workspace_id: str, email: str, role: str) -> dict[str, Any]:
    rows = _execute(
        _table("employer_members").insert(
            {
                "employer_id": workspace_id,
                "email": email,
                "role": role,
                "status": "invited",
            }
        )
    )
    if not rows:
        raise ApiHttpError(503, "Invitation could not be confirmed.")
    return rows[0]


def change_member(workspace_id: str, member_id: str, role: str | None) -> dict[str, Any]:
    table = _table("employer_members")
    operation = table.delete() if role is None else table.update({"role": role})
    rows = _execute(operation.eq("employer_id", workspace_id).eq("id", member_id))
    if not rows:
        raise ApiHttpError(404, "Workspace member not found.")
    return rows[0]


def update_profile(workspace_id: str, changes: dict[str, str | None]) -> dict[str, Any]:
    rows = _table("employers").update(changes).eq("id", workspace_id).execute().data
    if not rows or rows[0].get("id") != workspace_id:
        raise ApiHttpError(503, "Could not confirm the workspace update.")
    return rows[0]
