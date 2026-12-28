import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface AuthenticatedEmployer {
  id: string;
  actor_user_id: string;
  actor_email: string;
  role: "owner" | "recruiter" | "reviewer";
  email: string;
  company_name: string;
  plan_tier: string;
  max_screenings: number;
  screenings_used: number;
  calendly_url: string | null;
}

export function getSupabaseServerConfig(): {
  url: string;
  serviceRoleKey: string;
  bucket: string;
} | null {
  const url =
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    "";
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_KEY?.trim() ||
    "";
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "resumes";

  if (!url || !serviceRoleKey) {
    return null;
  }
  return { url, serviceRoleKey, bucket };
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const cfg = getSupabaseServerConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function authenticateEmployerFromSupabase(
  supabase: SupabaseClient,
  authHeader: string | null
): Promise<AuthenticatedEmployer> {
  if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
    throw new AuthHttpError(
      401,
      "Authentication required. Provide a valid Bearer access token."
    );
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AuthHttpError(401, "Empty Bearer token.");
  }

  const { data: userRes, error: userErr } = await supabase.auth.getUser(token);
  if (userErr || !userRes?.user?.id) {
    throw new AuthHttpError(401, "Invalid or expired Supabase session token.");
  }

  const user = userRes.user;
  const userId = user.id;
  const actorEmail = (user.email ?? "").trim().toLowerCase();
  // Only an accepted membership bound to this verified user can select a team.
  const { data: members, error: membershipError } = await supabase
    .from("employer_members")
    .select("employer_id, role")
    .eq("user_id", userId)
    .eq("status", "active")
    .limit(2);
  if (membershipError || !Array.isArray(members)) {
    throw new AuthHttpError(503, "Workspace membership unavailable.");
  }
  if (members.length > 1) {
    throw new AuthHttpError(409, "Multiple active teams. Ask a workspace owner to remove the extra membership.");
  }

  let workspaceId = userId;
  let role: AuthenticatedEmployer["role"] = "owner";
  if (members.length === 1) {
    const member = members[0];
    if (!member.employer_id || !["reviewer", "recruiter"].includes(member.role)) {
      throw new AuthHttpError(403, "Invalid workspace membership.");
    }
    workspaceId = member.employer_id;
    role = member.role;
  }

  const { data: row, error: workspaceError } = await supabase
    .from("employers")
    .select(
      "id, company_name, email, plan_tier, max_screenings, screenings_used, calendly_url"
    )
    .eq("id", workspaceId)
    .maybeSingle();

  if (workspaceError) {
    throw new AuthHttpError(503, "Workspace lookup unavailable.");
  }
  if (!row || row.id !== workspaceId) {
    throw new AuthHttpError(403, "Workspace unavailable.");
  }

  return {
    id: String(row.id),
    actor_user_id: userId,
    actor_email: actorEmail || String(row.email || ""),
    role,
    email: String(row.email || actorEmail),
    company_name: String(row.company_name || "My Company"),
    plan_tier: String(row.plan_tier || "free_pilot"),
    max_screenings: Number(row.max_screenings ?? 15),
    screenings_used: Number(row.screenings_used ?? 0),
    calendly_url: (row.calendly_url as string | null) ?? null,
  };
}

export class AuthHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
