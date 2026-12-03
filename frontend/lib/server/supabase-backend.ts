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
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fallbackCompany = String(metadata.company_name || "My Company").trim();

  let memberRow: {
    id: string;
    employer_id: string;
    role: string;
  } | null = null;

  try {
    const { data: mData } = await supabase
      .from("employer_members")
      .select("id, employer_id, user_id, email, role, status")
      .eq("user_id", userId)
      .maybeSingle();

    if (mData) {
      memberRow = mData;
    } else if (actorEmail) {
      const { data: eData } = await supabase
        .from("employer_members")
        .select("id, employer_id, user_id, email, role, status")
        .eq("email", actorEmail)
        .maybeSingle();
      if (eData) {
        memberRow = eData;
        await supabase
          .from("employer_members")
          .update({ user_id: userId, status: "active" })
          .eq("id", eData.id);
      }
    }
  } catch {
    memberRow = null;
  }

  let workspaceId = memberRow ? String(memberRow.employer_id) : userId;
  let role = (memberRow?.role || "owner") as "owner" | "recruiter" | "reviewer";

  const { data: empRow } = await supabase
    .from("employers")
    .select(
      "id, company_name, email, plan_tier, max_screenings, screenings_used, calendly_url"
    )
    .eq("id", workspaceId)
    .maybeSingle();

  let row = empRow;
  if (!row) {
    const { data: inserted } = await supabase
      .from("employers")
      .insert({
        id: userId,
        company_name: fallbackCompany || "My Company",
        email: actorEmail,
        plan_tier: "free_pilot",
        max_screenings: 15,
        screenings_used: 0,
      })
      .select("*")
      .single();
    row = inserted;
    workspaceId = userId;
    role = "owner";
  }

  if (!row) {
    throw new AuthHttpError(500, "Could not resolve employer workspace.");
  }

  return {
    id: String(row.id),
    actor_user_id: userId,
    actor_email: actorEmail || String(row.email || ""),
    role,
    email: String(row.email || actorEmail),
    company_name: String(row.company_name || fallbackCompany),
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
