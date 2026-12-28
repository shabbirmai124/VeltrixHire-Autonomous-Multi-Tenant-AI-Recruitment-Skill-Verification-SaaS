import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authenticateEmployerFromSupabase, AuthHttpError } from "@/lib/server/supabase-backend";

type Member = { employer_id: string; role: string };

function provider(rows: Member[] | null, profileExists = true) {
  return {
    auth: {
      async getUser(token: string) {
        assert.equal(token, "test-access-token");
        return { data: { user: { id: "person", email: "actor@example.test" } } };
      },
    },
    from(table: string) {
      const filters: Record<string, string> = {};
      return {
        select() { return this; },
        eq(key: string, value: string) { filters[key] = value; return this; },
        async limit(count: number) {
          assert.equal(table, "employer_members");
          assert.equal(count, 2);
          assert.deepEqual(filters, { user_id: "person", status: "active" });
          return { data: rows, error: rows ? null : { message: "private diagnostic" } };
        },
        async maybeSingle() {
          assert.equal(table, "employers");
          return { data: profileExists ? { id: filters.id, email: "owner@example.test" } : null };
        },
      };
    },
  } as unknown as SupabaseClient;
}

describe("Supabase workspace selection", () => {
  const auth = "Bearer test-access-token";
  it("scopes ownership to the verified user's personal workspace", async () => {
    const user = await authenticateEmployerFromSupabase(provider([]), auth);
    assert.equal(user.id, "person");
    assert.equal(user.role, "owner");
  });

  it("keeps the actor separate from the team and enforces the stored role", async () => {
    for (const role of ["recruiter", "reviewer"]) {
      const team = await authenticateEmployerFromSupabase(provider([{ employer_id: "team", role }]), auth);
      assert.equal(team.actor_user_id, "person");
      assert.equal(team.actor_email, "actor@example.test");
      assert.equal(team.id, "team");
      assert.equal(team.role, role);
    }
  });

  it("rejects missing, ambiguous, invalid and unavailable membership data", async () => {
    const member = { employer_id: "team", role: "reviewer" };
    for (const [client, status] of [
      [provider([member], false), 403],
      [provider([member, member]), 409],
      [provider([{ ...member, role: "owner" }]), 403],
      [provider(null), 503],
    ] as const) {
      await assert.rejects(authenticateEmployerFromSupabase(client, auth), (error: unknown) =>
        error instanceof AuthHttpError && error.status === status);
    }
  });
});
