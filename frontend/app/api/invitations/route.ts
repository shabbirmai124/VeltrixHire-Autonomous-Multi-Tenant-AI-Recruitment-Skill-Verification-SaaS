import { productionUnavailable } from "@/lib/server/production";
import { getSupabaseAdminClient } from "@/lib/server/supabase-backend";

async function invitations(request: Request) {
  const db = getSupabaseAdminClient();
  const fail = (status: number) => Response.json({ detail: "Cannot access invitation." }, { status });
  if (!db || productionUnavailable()) return fail(503);
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return fail(401);
  const { data: { user }, error } = await db.auth.getUser(token);
  if (error || !user?.email_confirmed_at || !user.email) return fail(403);

  const members = () => db.from("employer_members");
  if (request.method === "DELETE") {
    const { error } = await members().delete().eq("user_id", user.id).eq("status", "active");
    return error ? fail(503) : new Response(null, { status: 204 });
  }
  const email = user.email.trim().toLowerCase();
  if (request.method === "POST") {
    const id = (await request.json().catch(() => null))?.id;
    if (typeof id !== "string") return fail(400);
    const { error, data } = await members().update({ user_id: user.id, status: "active" })
      .eq("id", id).neq("employer_id", user.id).eq("email", email).is("user_id", null)
      .eq("status", "invited").in("role", ["recruiter", "reviewer"]).select("id").single();
    return error || !data ? fail(409) : new Response(null, { status: 204 });
  }
  const active = await members().select("id").eq("user_id", user.id).eq("status", "active").maybeSingle();
  if (active.error) return fail(503);
  if (active.data) return Response.json({ joined: true, invites: [] });
  const pending = await members().select("id, role, employers(company_name, email)")
    .eq("email", email).eq("status", "invited").is("user_id", null)
    .in("role", ["recruiter", "reviewer"]).neq("employer_id", user.id);
  return pending.error ? fail(503) : Response.json({ joined: false, invites: pending.data });
}

export { invitations as GET, invitations as POST, invitations as DELETE };
