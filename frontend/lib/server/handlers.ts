import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  evaluateResume,
  generateAssessmentQuestions,
  generateEmbedding,
  gradeAssessment,
  polishJobDescription,
  type TechnicalQuestionInternal,
} from "@/lib/server/ai";
import { buildDemoWorkspace } from "@/lib/server/demo-data";
import {
  sendAssessmentInviteEmail,
  sendShortlistAlertEmail,
} from "@/lib/server/email";
import { buildV1HealthPayload } from "@/lib/server/health";
import {
  extractResumeDocument,
  ResumeValidationError,
} from "@/lib/server/pdf";
import {
  executeCandidateCode,
  SandboxValidationError,
} from "@/lib/server/sandbox";
import {
  authenticateEmployerLocal,
} from "@/lib/server/local-auth";
import {
  getMemoryStore,
  toLeaderboardCandidate,
  type VeltrixMemoryStore,
} from "@/lib/server/store";
import {
  authenticateEmployerFromSupabase,
  AuthHttpError,
  getSupabaseAdminClient,
  getSupabaseServerConfig,
  type AuthenticatedEmployer,
} from "@/lib/server/supabase-backend";
import {
  escapeCsvCell,
  sanitizeExternalUrl,
} from "@/lib/url";
import {
  computeFinalScore,
  computeHybridMatchScore,
  cosineSimilarity,
  parsePgvector,
} from "@/lib/server/vector";
import type {
  AITraceItem,
  AnalyticsOverview,
  ApplicationApplyResult,
  ApplicationNote,
  ApplicationStage,
  AssessmentLobbyData,
  AssessmentStartData,
  AssessmentSubmitResult,
  AuditLogItem,
  BillingStatus,
  CodeExecutionResult,
  EmployerJob,
  JobAnalyticsBreakdown,
  JobPolishResult,
  LeaderboardCandidate,
  LeaderboardData,
  PublicJob,
  QuestionEvaluation,
  SanitizedQuestion,
  SemanticSearchMatch,
  SignedUrlResponse,
  TalentPoolCandidate,
  TeamMember,
  UpgradeRequestResult,
  WorkspaceSettings,
} from "@/lib/types";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const PASS_GATE_THRESHOLD = 70.0;
const ASSESSMENT_TIME_LIMIT_SECONDS = 720;
const ASSESSMENT_GRACE_SECONDS = 30;
const VALID_STAGES = new Set<ApplicationStage>([
  "Applied",
  "Testing",
  "Completed",
  "Shortlisted",
  "Rejected",
]);

function assertValidStage(raw: string): ApplicationStage {
  if (!VALID_STAGES.has(raw as ApplicationStage)) {
    throw new HttpError(
      400,
      "Invalid stage. Must be Applied, Testing, Completed, Shortlisted, or Rejected."
    );
  }
  return raw as ApplicationStage;
}

function clampPassThreshold(val: unknown): number {
  if (val === undefined || val === null) return PASS_GATE_THRESHOLD;
  const num = Number(val);
  if (!Number.isFinite(num)) return PASS_GATE_THRESHOLD;
  return Math.min(90, Math.max(50, Math.round(num)));
}

function clampAssessmentMinutes(val: unknown): number {
  if (val === undefined || val === null) return 12;
  const num = Number(val);
  if (!Number.isFinite(num)) return 12;
  return Math.min(30, Math.max(5, Math.round(num)));
}

function validateOptionalUrl(
  raw: string | null | undefined,
  fieldLabel: string
): string | null {
  if (!raw || !raw.trim()) return null;
  const safe = sanitizeExternalUrl(raw);
  if (!safe) {
    throw new HttpError(
      400,
      `${fieldLabel} must start with http:// or https://.`
    );
  }
  return safe;
}

function normalizeSkills(skills: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of skills) {
    const s = raw.trim();
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  }
  return out;
}

function sanitizeQuestions(
  questions: Array<{ id: number; question: string }>
): SanitizedQuestion[] {
  return (questions || []).map((q) => ({
    id: Number(q.id),
    question: String(q.question),
  }));
}

function computeRemainingSeconds(
  startedAt: string | null,
  limitSeconds: number
): number {
  if (!startedAt) return limitSeconds;
  const elapsed = Math.floor(
    (Date.now() - new Date(startedAt).getTime()) / 1000
  );
  return Math.max(0, limitSeconds - elapsed);
}

function requireRole(
  employer: AuthenticatedEmployer,
  ...allowed: Array<"owner" | "recruiter" | "reviewer">
): void {
  if (!allowed.includes(employer.role)) {
    throw new HttpError(
      403,
      `Action requires one of roles ${JSON.stringify(
        allowed
      )}; your workspace role is '${employer.role}'.`
    );
  }
}

async function recordSupabaseTrace(
  supabase: SupabaseClient,
  params: {
    employer_id: string;
    job_id?: string | null;
    application_id?: string | null;
    operation: string;
    model: string;
    prompt_tokens: number;
    completion_tokens: number;
    latency_ms: number;
  }
): Promise<void> {
  try {
    const total = params.prompt_tokens + params.completion_tokens;
    const cost =
      (params.prompt_tokens * 0.075 + params.completion_tokens * 0.3) /
      1_000_000;
    await supabase.from("ai_traces").insert({
      employer_id: params.employer_id,
      job_id: params.job_id ?? null,
      application_id: params.application_id ?? null,
      operation: params.operation,
      model: params.model,
      prompt_tokens: params.prompt_tokens,
      completion_tokens: params.completion_tokens,
      total_tokens: total,
      estimated_cost_usd: Number(cost.toFixed(6)),
      latency_ms: params.latency_ms,
      status: "ok",
    });
  } catch {
    // non-fatal telemetry
  }
}

function recordMemoryTrace(
  store: VeltrixMemoryStore,
  params: {
    employer_id: string;
    operation: string;
    model: string;
    prompt_tokens: number;
    completion_tokens: number;
    latency_ms: number;
  }
): void {
  const total = params.prompt_tokens + params.completion_tokens;
  const cost =
    (params.prompt_tokens * 0.075 + params.completion_tokens * 0.3) /
    1_000_000;
  store.traces.unshift({
    id: crypto.randomUUID(),
    employer_id: params.employer_id,
    operation: params.operation,
    model: params.model,
    prompt_tokens: params.prompt_tokens,
    completion_tokens: params.completion_tokens,
    total_tokens: total,
    estimated_cost_usd: Number(cost.toFixed(6)),
    latency_ms: params.latency_ms,
    status: "ok",
    created_at: new Date().toISOString(),
  });
  if (store.traces.length > 200) {
    store.traces.length = 200;
  }
}

async function recordAuditEvent(
  ctx:
    | { mode: "supabase"; supabase: SupabaseClient; employer: AuthenticatedEmployer }
    | { mode: "local"; store: VeltrixMemoryStore; employer: AuthenticatedEmployer },
  params: {
    action: string;
    entity_type: string;
    entity_id?: string | null;
    summary: string;
  }
): Promise<void> {
  const createdAt = new Date().toISOString();
  if (ctx.mode === "local") {
    ctx.store.auditLogs.unshift({
      id: crypto.randomUUID(),
      employer_id: ctx.employer.id,
      actor_email: ctx.employer.actor_email,
      actor_role: ctx.employer.role,
      action: params.action,
      entity_type: params.entity_type,
      entity_id: params.entity_id ?? null,
      summary: params.summary,
      created_at: createdAt,
    });
    if (ctx.store.auditLogs.length > 300) {
      ctx.store.auditLogs.length = 300;
    }
    return;
  }

  try {
    await ctx.supabase.from("audit_logs").insert({
      employer_id: ctx.employer.id,
      actor_email: ctx.employer.actor_email,
      actor_role: ctx.employer.role,
      action: params.action,
      entity_type: params.entity_type,
      entity_id: params.entity_id ?? null,
      summary: params.summary,
    });
  } catch {
    // non-fatal if audit_logs migration hasn't been applied yet
  }
}

async function resolveEmployerContext(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<
  | {
      mode: "supabase";
      supabase: SupabaseClient;
      employer: AuthenticatedEmployer;
    }
  | {
      mode: "local";
      store: VeltrixMemoryStore;
      employer: AuthenticatedEmployer;
    }
> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
    return { mode: "supabase", supabase, employer };
  }
  const employer = authenticateEmployerLocal(authHeader, cookieHeader);
  if (!employer) {
    throw new HttpError(401, "Sign in to access your employer workspace.");
  }
  return { mode: "local", store: getMemoryStore(), employer };
}

function requireMemoryJobOwner(
  store: VeltrixMemoryStore,
  jobId: string,
  employerId: string
) {
  const job = store.jobs.get(jobId);
  if (!job) {
    throw new HttpError(404, "Job not found.");
  }
  if (job.employer_id !== employerId) {
    throw new HttpError(403, "You do not have permission to access this job.");
  }
  return job;
}

async function requireSupabaseJobOwner(
  supabase: SupabaseClient,
  jobId: string,
  employerId: string
): Promise<Record<string, unknown>> {
  const { data: job } = await supabase
    .from("jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();

  if (!job) {
    throw new HttpError(404, "Job not found.");
  }
  if (String(job.employer_id) !== employerId) {
    throw new HttpError(403, "You do not have permission to access this job.");
  }
  return job as Record<string, unknown>;
}

export async function handleHealth() {
  return buildV1HealthPayload();
}

export async function handleDemoWorkspace() {
  return buildDemoWorkspace();
}

export async function handleDemoJob(jobId: string): Promise<LeaderboardData> {
  const workspace = buildDemoWorkspace();
  const board = workspace.leaderboards[jobId];
  if (!board) {
    throw new HttpError(404, "Demo job not found.");
  }
  return board;
}

export async function handleListPublicJobs(
  q: string | null,
  location: string | null
): Promise<PublicJob[]> {
  const qLower = (q ?? "").trim().toLowerCase();
  const locLower = (location ?? "").trim().toLowerCase();

  const supabase = getSupabaseAdminClient();
  let rows: PublicJob[] = [];

  if (supabase) {
    const { data } = await supabase
      .from("jobs")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(50);

    rows = (data ?? []).map((r) => ({
      id: String(r.id),
      company_name: String(r.company_name),
      title: String(r.title),
      department: String(r.department),
      experience_level: String(r.experience_level),
      location: String(r.location),
      salary_range: (r.salary_range as string | null) ?? null,
      employment_type: String(r.employment_type),
      description: String(r.description),
      required_skills: Array.isArray(r.required_skills)
        ? (r.required_skills as string[])
        : [],
      pass_threshold: Number(
        (r as Record<string, unknown>).pass_threshold ?? PASS_GATE_THRESHOLD
      ),
      assessment_minutes: Number(
        (r as Record<string, unknown>).assessment_minutes ?? 12
      ),
      is_active: Boolean(r.is_active),
      created_at: String(r.created_at),
    }));
  } else {
    const store = getMemoryStore();
    rows = Array.from(store.jobs.values())
      .filter((j) => j.is_active)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((j) => ({
        id: j.id,
        company_name: j.company_name,
        title: j.title,
        department: j.department,
        experience_level: j.experience_level,
        location: j.location,
        salary_range: j.salary_range,
        employment_type: j.employment_type,
        description: j.description,
        required_skills: j.required_skills,
        pass_threshold: j.pass_threshold ?? PASS_GATE_THRESHOLD,
        assessment_minutes: j.assessment_minutes ?? 12,
        is_active: j.is_active,
        created_at: j.created_at,
      }));
  }

  return rows.filter((row) => {
    if (qLower) {
      const haystack = [
        row.title,
        row.company_name,
        row.description,
        row.required_skills.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(qLower)) return false;
    }
    if (locLower && !row.location.toLowerCase().includes(locLower)) {
      return false;
    }
    return true;
  });
}

export async function handleGetPublicJob(jobId: string): Promise<PublicJob> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { data: row } = await supabase
      .from("jobs")
      .select("*")
      .eq("id", jobId)
      .eq("is_active", true)
      .maybeSingle();

    if (!row) {
      throw new HttpError(
        404,
        "This job posting was not found or is no longer accepting applications."
      );
    }
    return {
      id: String(row.id),
      company_name: String(row.company_name),
      title: String(row.title),
      department: String(row.department),
      experience_level: String(row.experience_level),
      location: String(row.location),
      salary_range: (row.salary_range as string | null) ?? null,
      employment_type: String(row.employment_type),
      description: String(row.description),
      required_skills: Array.isArray(row.required_skills)
        ? (row.required_skills as string[])
        : [],
      pass_threshold: Number(
        (row as Record<string, unknown>).pass_threshold ?? PASS_GATE_THRESHOLD
      ),
      assessment_minutes: Number(
        (row as Record<string, unknown>).assessment_minutes ?? 12
      ),
      is_active: Boolean(row.is_active),
      created_at: String(row.created_at),
    };
  }

  const store = getMemoryStore();
  const job = store.jobs.get(jobId);
  if (!job || !job.is_active) {
    throw new HttpError(
      404,
      "This job posting was not found or is no longer accepting applications."
    );
  }
  return {
    id: job.id,
    company_name: job.company_name,
    title: job.title,
    department: job.department,
    experience_level: job.experience_level,
    location: job.location,
    salary_range: job.salary_range,
    employment_type: job.employment_type,
    description: job.description,
    required_skills: job.required_skills,
    pass_threshold: job.pass_threshold ?? PASS_GATE_THRESHOLD,
    assessment_minutes: job.assessment_minutes ?? 12,
    is_active: job.is_active,
    created_at: job.created_at,
  };
}

export async function handlePolishJob(
  authHeader: string | null,
  body: {
    title?: string;
    experience_level?: string;
    required_skills?: string[];
    rough_bullets?: string;
  },
  cookieHeader?: string | null
): Promise<JobPolishResult> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  requireRole(ctx.employer, "owner", "recruiter");

  const title = (body.title ?? "").trim();
  const roughBullets = (body.rough_bullets ?? "").trim();
  if (title.length < 2 || roughBullets.length < 10) {
    throw new HttpError(
      400,
      "Provide a job title and at least 10 characters of rough notes."
    );
  }

  const { data, usage } = await polishJobDescription({
    title,
    roughBullets,
    experienceLevel: body.experience_level ?? "Mid-Senior",
    requiredSkills: normalizeSkills(body.required_skills ?? []),
  });

  if (ctx.mode === "supabase") {
    await recordSupabaseTrace(ctx.supabase, {
      employer_id: ctx.employer.id,
      operation: "job_polish",
      model: usage.model,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      latency_ms: usage.latency_ms,
    });
  } else {
    recordMemoryTrace(ctx.store, {
      employer_id: ctx.employer.id,
      operation: "job_polish",
      model: usage.model,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      latency_ms: usage.latency_ms,
    });
  }

  return {
    polished_description: data.polished_description,
    suggested_skills: data.suggested_skills,
    ai_latency_ms: usage.latency_ms,
  };
}

export async function handleListEmployerJobs(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<EmployerJob[]> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);

  if (ctx.mode === "local") {
    const employerJobs = Array.from(ctx.store.jobs.values())
      .filter((j) => j.employer_id === ctx.employer.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const totalCounts = new Map<string, number>();
    const qualifiedCounts = new Map<string, number>();
    const thresholdMap = new Map<string, number>(
      employerJobs.map((j) => [j.id, j.pass_threshold ?? PASS_GATE_THRESHOLD])
    );
    for (const app of ctx.store.applications.values()) {
      const gate = thresholdMap.get(app.job_id) ?? PASS_GATE_THRESHOLD;
      totalCounts.set(app.job_id, (totalCounts.get(app.job_id) ?? 0) + 1);
      if (app.match_score >= gate) {
        qualifiedCounts.set(
          app.job_id,
          (qualifiedCounts.get(app.job_id) ?? 0) + 1
        );
      }
    }

    return employerJobs.map((j) => ({
      id: j.id,
      employer_id: j.employer_id,
      company_name: j.company_name,
      title: j.title,
      department: j.department,
      experience_level: j.experience_level,
      location: j.location,
      salary_range: j.salary_range,
      employment_type: j.employment_type,
      calendly_url: j.calendly_url,
      description: j.description,
      required_skills: j.required_skills,
      pass_threshold: j.pass_threshold ?? PASS_GATE_THRESHOLD,
      assessment_minutes: j.assessment_minutes ?? 12,
      is_active: j.is_active,
      applicant_count: totalCounts.get(j.id) ?? 0,
      qualified_count: qualifiedCounts.get(j.id) ?? 0,
      created_at: j.created_at,
    }));
  }

  const { supabase, employer } = ctx;
  const { data: jobRows } = await supabase
    .from("jobs")
    .select("*")
    .eq("employer_id", employer.id)
    .order("created_at", { ascending: false });

  if (!jobRows || jobRows.length === 0) return [];

  const jobIds = jobRows.map((j) => String(j.id));
  const { data: appRows } = await supabase
    .from("applications")
    .select("job_id, match_score")
    .in("job_id", jobIds);

  const totalCounts = new Map<string, number>();
  const qualifiedCounts = new Map<string, number>();
  const thresholdMap = new Map<string, number>(
    jobRows.map((j) => [
      String(j.id),
      Number((j as Record<string, unknown>).pass_threshold ?? PASS_GATE_THRESHOLD),
    ])
  );
  for (const app of appRows ?? []) {
    const jid = String(app.job_id);
    const gate = thresholdMap.get(jid) ?? PASS_GATE_THRESHOLD;
    totalCounts.set(jid, (totalCounts.get(jid) ?? 0) + 1);
    if (Number(app.match_score ?? 0) >= gate) {
      qualifiedCounts.set(jid, (qualifiedCounts.get(jid) ?? 0) + 1);
    }
  }

  return jobRows.map((row) => ({
    id: String(row.id),
    employer_id: String(row.employer_id),
    company_name: String(row.company_name),
    title: String(row.title),
    department: String(row.department),
    experience_level: String(row.experience_level),
    location: String(row.location),
    salary_range: (row.salary_range as string | null) ?? null,
    employment_type: String(row.employment_type),
    calendly_url: (row.calendly_url as string | null) ?? null,
    description: String(row.description),
    required_skills: Array.isArray(row.required_skills)
      ? (row.required_skills as string[])
      : [],
    pass_threshold: Number(
      (row as Record<string, unknown>).pass_threshold ?? PASS_GATE_THRESHOLD
    ),
    assessment_minutes: Number(
      (row as Record<string, unknown>).assessment_minutes ?? 12
    ),
    is_active: Boolean(row.is_active),
    applicant_count: totalCounts.get(String(row.id)) ?? 0,
    qualified_count: qualifiedCounts.get(String(row.id)) ?? 0,
    created_at: String(row.created_at),
  }));
}

export async function handleCreateJob(
  authHeader: string | null,
  body: {
    title?: string;
    department?: string;
    experience_level?: string;
    location?: string;
    salary_range?: string | null;
    employment_type?: string;
    calendly_url?: string | null;
    description?: string;
    required_skills?: string[];
    pass_threshold?: number;
    assessment_minutes?: number;
  },
  cookieHeader?: string | null
): Promise<EmployerJob> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  requireRole(employer, "owner", "recruiter");

  if (employer.plan_tier === "free_pilot") {
    if (ctx.mode === "supabase") {
      const { data: activeJobs } = await ctx.supabase
        .from("jobs")
        .select("id")
        .eq("employer_id", employer.id)
        .eq("is_active", true);
      if (activeJobs && activeJobs.length >= 1) {
        throw new HttpError(
          402,
          "Free Pilot allows 1 active job post at a time. Upgrade to Veltrix Pro or pause an existing job to publish another."
        );
      }
    } else {
      const activeCount = Array.from(ctx.store.jobs.values()).filter(
        (j) => j.employer_id === employer.id && j.is_active
      ).length;
      if (activeCount >= 1) {
        throw new HttpError(
          402,
          "Free Pilot allows 1 active job post at a time. Upgrade to Veltrix Pro or pause an existing job to publish another."
        );
      }
    }
  }

  const skills = normalizeSkills(body.required_skills ?? []);
  if (skills.length === 0) {
    throw new HttpError(400, "Provide at least one required technical skill.");
  }

  const title = (body.title ?? "").trim();
  const description = (body.description ?? "").trim();
  if (title.length < 2 || description.length < 30) {
    throw new HttpError(
      400,
      "Provide a job title and at least 30 characters of description."
    );
  }

  const safeCalendly = validateOptionalUrl(body.calendly_url, "Calendar booking URL");
  const passThreshold = clampPassThreshold(body.pass_threshold);
  const assessmentMinutes = clampAssessmentMinutes(body.assessment_minutes);

  const expLevel = (body.experience_level ?? "Mid-Senior").trim();
  const embedInput = `${title} (${expLevel})\nSkills: ${skills.join(
    ", "
  )}\n${description}`;
  const { vector: jobEmbedding, usage } = await generateEmbedding(
    embedInput,
    "RETRIEVAL_DOCUMENT"
  );

  if (ctx.mode === "local") {
    const newJobId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const storedJob = {
      id: newJobId,
      employer_id: employer.id,
      company_name: employer.company_name,
      title,
      department: (body.department ?? "Engineering").trim() || "Engineering",
      experience_level: expLevel || "Mid-Senior",
      location: (body.location ?? "Remote").trim() || "Remote",
      salary_range: body.salary_range?.trim() || null,
      employment_type:
        (body.employment_type ?? "Full-time").trim() || "Full-time",
      calendly_url: safeCalendly,
      description,
      required_skills: skills,
      pass_threshold: passThreshold,
      assessment_minutes: assessmentMinutes,
      is_active: true,
      applicant_count: 0,
      qualified_count: 0,
      created_at: createdAt,
      job_embedding: jobEmbedding,
    };
    ctx.store.jobs.set(newJobId, storedJob);
    recordMemoryTrace(ctx.store, {
      employer_id: employer.id,
      operation: "job_embedding",
      model: usage.model,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      latency_ms: usage.latency_ms,
    });
    await recordAuditEvent(ctx, {
      action: "job.created",
      entity_type: "job",
      entity_id: newJobId,
      summary: `Published ${title} pipeline (${passThreshold}+ gate, ${assessmentMinutes}m check).`,
    });
    const { job_embedding: _omit, ...publicShape } = storedJob;
    void _omit;
    return publicShape;
  }

  const basePayload = {
    employer_id: employer.id,
    company_name: employer.company_name,
    title,
    department: (body.department ?? "Engineering").trim() || "Engineering",
    experience_level: expLevel || "Mid-Senior",
    location: (body.location ?? "Remote").trim() || "Remote",
    salary_range: body.salary_range?.trim() || null,
    employment_type: (body.employment_type ?? "Full-time").trim() || "Full-time",
    calendly_url: safeCalendly,
    description,
    required_skills: skills,
    job_embedding: jobEmbedding,
    is_active: true,
  };

  let { data: row, error } = await ctx.supabase
    .from("jobs")
    .insert({
      ...basePayload,
      pass_threshold: passThreshold,
      assessment_minutes: assessmentMinutes,
    })
    .select("*")
    .single();

  if (error) {
    // Fallback if database schema hasn't added pass_threshold/assessment_minutes yet
    const retry = await ctx.supabase
      .from("jobs")
      .insert(basePayload)
      .select("*")
      .single();
    row = retry.data;
    error = retry.error;
  }

  if (error || !row) {
    throw new HttpError(500, error?.message || "Failed to create job.");
  }

  await recordSupabaseTrace(ctx.supabase, {
    employer_id: employer.id,
    job_id: String(row.id),
    operation: "job_embedding",
    model: usage.model,
    prompt_tokens: usage.prompt_tokens,
    completion_tokens: usage.completion_tokens,
    latency_ms: usage.latency_ms,
  });

  await recordAuditEvent(ctx, {
    action: "job.created",
    entity_type: "job",
    entity_id: String(row.id),
    summary: `Published ${title} pipeline (${passThreshold}+ gate, ${assessmentMinutes}m check).`,
  });

  return {
    id: String(row.id),
    employer_id: String(row.employer_id),
    company_name: String(row.company_name),
    title: String(row.title),
    department: String(row.department),
    experience_level: String(row.experience_level),
    location: String(row.location),
    salary_range: (row.salary_range as string | null) ?? null,
    employment_type: String(row.employment_type),
    calendly_url: (row.calendly_url as string | null) ?? null,
    description: String(row.description),
    required_skills: Array.isArray(row.required_skills)
      ? (row.required_skills as string[])
      : [],
    pass_threshold: Number(
      (row as Record<string, unknown>).pass_threshold ?? passThreshold
    ),
    assessment_minutes: Number(
      (row as Record<string, unknown>).assessment_minutes ?? assessmentMinutes
    ),
    is_active: Boolean(row.is_active),
    applicant_count: 0,
    qualified_count: 0,
    created_at: String(row.created_at),
  };
}

export async function handleUpdateJob(
  authHeader: string | null,
  jobId: string,
  body: {
    is_active?: boolean;
    title?: string;
    department?: string;
    experience_level?: string;
    location?: string;
    salary_range?: string | null;
    employment_type?: string;
    calendly_url?: string | null;
    description?: string;
    required_skills?: string[];
    pass_threshold?: number;
    assessment_minutes?: number;
  },
  cookieHeader?: string | null
): Promise<EmployerJob> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  requireRole(employer, "owner", "recruiter");

  if (body.title !== undefined && body.title.trim().length < 2) {
    throw new HttpError(400, "Job title must be at least 2 characters.");
  }
  if (body.description !== undefined && body.description.trim().length < 30) {
    throw new HttpError(400, "Job description must be at least 30 characters.");
  }
  const safeCalendly =
    body.calendly_url !== undefined
      ? validateOptionalUrl(body.calendly_url, "Calendar booking URL")
      : undefined;

  if (ctx.mode === "local") {
    const existing = requireMemoryJobOwner(ctx.store, jobId, employer.id);
    if (
      body.is_active === true &&
      !existing.is_active &&
      employer.plan_tier === "free_pilot"
    ) {
      const otherActive = Array.from(ctx.store.jobs.values()).filter(
        (j) =>
          j.employer_id === employer.id && j.is_active && j.id !== jobId
      ).length;
      if (otherActive >= 1) {
        throw new HttpError(
          402,
          "Free Pilot supports 1 active job at a time. Pause another job or upgrade to Veltrix Pro."
        );
      }
    }

    if (body.is_active !== undefined) existing.is_active = body.is_active;
    if (body.title !== undefined) existing.title = body.title.trim();
    if (body.department !== undefined && body.department.trim())
      existing.department = body.department.trim();
    if (body.experience_level !== undefined && body.experience_level.trim())
      existing.experience_level = body.experience_level.trim();
    if (body.location !== undefined && body.location.trim())
      existing.location = body.location.trim();
    if (body.salary_range !== undefined)
      existing.salary_range = body.salary_range?.trim() || null;
    if (body.employment_type !== undefined && body.employment_type.trim())
      existing.employment_type = body.employment_type.trim();
    if (safeCalendly !== undefined) existing.calendly_url = safeCalendly;
    if (body.description !== undefined)
      existing.description = body.description.trim();
    if (body.required_skills !== undefined) {
      const normalized = normalizeSkills(body.required_skills);
      if (normalized.length === 0) {
        throw new HttpError(400, "Provide at least one required technical skill.");
      }
      existing.required_skills = normalized;
    }
    if (body.pass_threshold !== undefined) {
      existing.pass_threshold = clampPassThreshold(body.pass_threshold);
    }
    if (body.assessment_minutes !== undefined) {
      existing.assessment_minutes = clampAssessmentMinutes(
        body.assessment_minutes
      );
    }

    if (
      body.title !== undefined ||
      body.experience_level !== undefined ||
      body.required_skills !== undefined ||
      body.description !== undefined
    ) {
      const embedInput = `${existing.title} (${existing.experience_level})\nSkills: ${existing.required_skills.join(
        ", "
      )}\n${existing.description}`;
      const { vector } = await generateEmbedding(
        embedInput,
        "RETRIEVAL_DOCUMENT"
      );
      existing.job_embedding = vector;
    }

    const appsForJob = Array.from(ctx.store.applications.values()).filter(
      (a) => a.job_id === jobId
    );
    const gate = existing.pass_threshold ?? PASS_GATE_THRESHOLD;
    existing.applicant_count = appsForJob.length;
    existing.qualified_count = appsForJob.filter(
      (a) => a.match_score >= gate
    ).length;

    await recordAuditEvent(ctx, {
      action: "job.updated",
      entity_type: "job",
      entity_id: jobId,
      summary: `Updated ${existing.title} (${existing.is_active ? "Active" : "Paused"}).`,
    });

    const { job_embedding: _omit, ...publicShape } = existing;
    void _omit;
    return {
      ...publicShape,
      pass_threshold: existing.pass_threshold ?? PASS_GATE_THRESHOLD,
      assessment_minutes: existing.assessment_minutes ?? 12,
    };
  }

  const existing = await requireSupabaseJobOwner(
    ctx.supabase,
    jobId,
    employer.id
  );

  if (
    body.is_active === true &&
    !existing.is_active &&
    employer.plan_tier === "free_pilot"
  ) {
    const { data: activeJobs } = await ctx.supabase
      .from("jobs")
      .select("id")
      .eq("employer_id", employer.id)
      .eq("is_active", true)
      .neq("id", jobId);
    if (activeJobs && activeJobs.length >= 1) {
      throw new HttpError(
        402,
        "Free Pilot supports 1 active job at a time. Pause another job or upgrade to Veltrix Pro."
      );
    }
  }

  const updates: Record<string, unknown> = {};
  if (body.is_active !== undefined) updates.is_active = body.is_active;
  if (body.title !== undefined) updates.title = body.title.trim();
  if (body.department !== undefined && body.department.trim())
    updates.department = body.department.trim();
  if (body.experience_level !== undefined && body.experience_level.trim())
    updates.experience_level = body.experience_level.trim();
  if (body.location !== undefined && body.location.trim())
    updates.location = body.location.trim();
  if (body.salary_range !== undefined)
    updates.salary_range = body.salary_range?.trim() || null;
  if (body.employment_type !== undefined && body.employment_type.trim())
    updates.employment_type = body.employment_type.trim();
  if (safeCalendly !== undefined) updates.calendly_url = safeCalendly;
  if (body.description !== undefined)
    updates.description = body.description.trim();
  if (body.required_skills !== undefined) {
    const normalized = normalizeSkills(body.required_skills);
    if (normalized.length === 0) {
      throw new HttpError(400, "Provide at least one required technical skill.");
    }
    updates.required_skills = normalized;
  }
  if (body.pass_threshold !== undefined) {
    updates.pass_threshold = clampPassThreshold(body.pass_threshold);
  }
  if (body.assessment_minutes !== undefined) {
    updates.assessment_minutes = clampAssessmentMinutes(
      body.assessment_minutes
    );
  }

  if (
    body.title !== undefined ||
    body.experience_level !== undefined ||
    body.required_skills !== undefined ||
    body.description !== undefined
  ) {
    const nextTitle = String(updates.title ?? existing.title);
    const nextExp = String(
      updates.experience_level ?? existing.experience_level
    );
    const nextSkills = (updates.required_skills ??
      existing.required_skills ??
      []) as string[];
    const nextDesc = String(updates.description ?? existing.description);
    const embedInput = `${nextTitle} (${nextExp})\nSkills: ${nextSkills.join(
      ", "
    )}\n${nextDesc}`;
    const { vector } = await generateEmbedding(
      embedInput,
      "RETRIEVAL_DOCUMENT"
    );
    updates.job_embedding = vector;
  }

  let updated = existing;
  if (Object.keys(updates).length > 0) {
    const { data, error } = await ctx.supabase
      .from("jobs")
      .update(updates)
      .eq("id", jobId)
      .select("*")
      .single();
    if (error && ("pass_threshold" in updates || "assessment_minutes" in updates)) {
      delete updates.pass_threshold;
      delete updates.assessment_minutes;
      const retry = await ctx.supabase
        .from("jobs")
        .update(updates)
        .eq("id", jobId)
        .select("*")
        .single();
      if (retry.data) updated = retry.data as Record<string, unknown>;
    } else if (data) {
      updated = data as Record<string, unknown>;
    }
  }

  const { data: appRows } = await ctx.supabase
    .from("applications")
    .select("match_score")
    .eq("job_id", jobId);

  const gate = Number(updated.pass_threshold ?? PASS_GATE_THRESHOLD);
  const apps = appRows ?? [];

  await recordAuditEvent(ctx, {
    action: "job.updated",
    entity_type: "job",
    entity_id: jobId,
    summary: `Updated ${String(updated.title)} (${Boolean(updated.is_active) ? "Active" : "Paused"}).`,
  });

  return {
    id: String(updated.id),
    employer_id: String(updated.employer_id),
    company_name: String(updated.company_name),
    title: String(updated.title),
    department: String(updated.department),
    experience_level: String(updated.experience_level),
    location: String(updated.location),
    salary_range: (updated.salary_range as string | null) ?? null,
    employment_type: String(updated.employment_type),
    calendly_url: (updated.calendly_url as string | null) ?? null,
    description: String(updated.description),
    required_skills: Array.isArray(updated.required_skills)
      ? (updated.required_skills as string[])
      : [],
    pass_threshold: gate,
    assessment_minutes: Number(updated.assessment_minutes ?? 12),
    is_active: Boolean(updated.is_active),
    applicant_count: apps.length,
    qualified_count: apps.filter((a) => Number(a.match_score ?? 0) >= gate).length,
    created_at: String(updated.created_at),
  };
}

export async function handleDeleteJob(
  authHeader: string | null,
  jobId: string,
  cookieHeader?: string | null
): Promise<void> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  requireRole(employer, "owner", "recruiter");

  if (ctx.mode === "local") {
    const existing = requireMemoryJobOwner(ctx.store, jobId, employer.id);
    ctx.store.jobs.delete(jobId);
    for (const [appId, app] of Array.from(ctx.store.applications.entries())) {
      if (app.job_id === jobId) {
        ctx.store.applications.delete(appId);
        ctx.store.assessments.delete(appId);
        ctx.store.notes.delete(appId);
      }
    }
    await recordAuditEvent(ctx, {
      action: "job.deleted",
      entity_type: "job",
      entity_id: jobId,
      summary: `Archived and removed ${existing.title} pipeline.`,
    });
    return;
  }

  const existing = await requireSupabaseJobOwner(
    ctx.supabase,
    jobId,
    employer.id
  );
  const { error } = await ctx.supabase.from("jobs").delete().eq("id", jobId);
  if (error) {
    throw new HttpError(500, error.message || "Could not remove job pipeline.");
  }
  await recordAuditEvent(ctx, {
    action: "job.deleted",
    entity_type: "job",
    entity_id: jobId,
    summary: `Archived and removed ${String(existing.title)} pipeline.`,
  });
}

export async function handleJobLeaderboard(
  authHeader: string | null,
  jobId: string,
  cookieHeader?: string | null
): Promise<LeaderboardData> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;

  if (ctx.mode === "local") {
    const job = requireMemoryJobOwner(ctx.store, jobId, employer.id);
    const apps = Array.from(ctx.store.applications.values())
      .filter((a) => a.job_id === jobId)
      .sort((a, b) => b.final_score - a.final_score);

    const candidates = apps.map((app) =>
      toLeaderboardCandidate(app, ctx.store.assessments.get(app.id))
    );
    const passedGate = candidates.filter(
      (c) => c.match_score >= PASS_GATE_THRESHOLD
    ).length;
    const completedVer = candidates.filter(
      (c) => c.assessment_status === "graded"
    ).length;
    const shortlisted = candidates.filter(
      (c) => c.stage === "Shortlisted"
    ).length;
    const avgFinal =
      candidates.length > 0
        ? Number(
            (
              candidates.reduce((s, c) => s + c.final_score, 0) /
              candidates.length
            ).toFixed(1)
          )
        : 0;

    return {
      job_id: job.id,
      job_title: job.title,
      company_name: job.company_name,
      summary: {
        total_applied: candidates.length,
        passed_cv_gate: passedGate,
        completed_verification: completedVer,
        shortlisted_count: shortlisted,
        avg_final_score: avgFinal,
      },
      candidates,
    };
  }

  const { supabase } = ctx;
  const job = await requireSupabaseJobOwner(supabase, jobId, employer.id);

  const { data: appRows } = await supabase
    .from("applications")
    .select(
      "id, candidate_name, candidate_email, linkedin_github_url, years_of_experience, strongest_project, education, extracted_skills, semantic_similarity, rubric_score, match_score, technical_score, final_score, matched_strengths, missing_gaps, ai_reasoning_summary, ai_latency_ms, stage, resume_storage_path, created_at"
    )
    .eq("job_id", jobId)
    .order("final_score", { ascending: false });

  const apps = appRows ?? [];
  const appIds = apps.map((a) => String(a.id));

  const assessMap = new Map<string, Record<string, unknown>>();
  if (appIds.length > 0) {
    const { data: assessRows } = await supabase
      .from("assessments")
      .select(
        "application_id, questions, answers, question_evaluations, tab_switches, paste_burst_count, overtime_flagged, time_taken_seconds, grading_feedback, status"
      )
      .in("application_id", appIds);
    for (const row of assessRows ?? []) {
      assessMap.set(String(row.application_id), row as Record<string, unknown>);
    }
  }

  const candidates: LeaderboardCandidate[] = apps.map((app) => {
    const appId = String(app.id);
    const assess = assessMap.get(appId);
    const qEvals: QuestionEvaluation[] = [];

    if (assess) {
      const qList = (assess.questions as Array<Record<string, unknown>>) ?? [];
      const aList = (assess.answers as Array<Record<string, unknown>>) ?? [];
      const eList =
        (assess.question_evaluations as Array<Record<string, unknown>>) ?? [];

      const qById = new Map(
        qList.map((q) => [Number(q.id ?? 0), String(q.question ?? "")])
      );
      const aById = new Map(
        aList.map((a) => [Number(a.question_id ?? 0), String(a.answer ?? "")])
      );

      for (const ev of eList) {
        const qid = Number(ev.question_id ?? 0);
        qEvals.push({
          question_id: qid,
          question: qById.get(qid) ?? `Question ${qid}`,
          answer: aById.get(qid) ?? "",
          score: Number(ev.score ?? 0),
          critique: String(ev.critique ?? ""),
        });
      }
    }

    return {
      id: appId,
      candidate_name: String(app.candidate_name),
      candidate_email: String(app.candidate_email),
      linkedin_github_url: (app.linkedin_github_url as string | null) ?? null,
      years_of_experience: Number(app.years_of_experience ?? 0),
      strongest_project: (app.strongest_project as string | null) ?? null,
      education: (app.education as string | null) ?? null,
      extracted_skills: Array.isArray(app.extracted_skills)
        ? (app.extracted_skills as string[])
        : [],
      semantic_similarity: Number(app.semantic_similarity ?? 0),
      rubric_score: Number(app.rubric_score ?? 0),
      match_score: Number(app.match_score ?? 0),
      technical_score: Number(app.technical_score ?? 0),
      final_score: Number(app.final_score ?? 0),
      matched_strengths: Array.isArray(app.matched_strengths)
        ? (app.matched_strengths as string[])
        : [],
      missing_gaps: Array.isArray(app.missing_gaps)
        ? (app.missing_gaps as string[])
        : [],
      ai_reasoning_summary:
        (app.ai_reasoning_summary as string | null) ?? null,
      ai_latency_ms: Number(app.ai_latency_ms ?? 0),
      stage: app.stage as ApplicationStage,
      has_resume_pdf: Boolean(app.resume_storage_path),
      assessment_status: assess ? String(assess.status) : null,
      tab_switches: assess ? Number(assess.tab_switches ?? 0) : 0,
      paste_burst_count: assess ? Number(assess.paste_burst_count ?? 0) : 0,
      overtime_flagged: assess ? Boolean(assess.overtime_flagged) : false,
      time_taken_seconds:
        assess && assess.time_taken_seconds != null
          ? Number(assess.time_taken_seconds)
          : null,
      grading_feedback: assess
        ? ((assess.grading_feedback as string | null) ?? null)
        : null,
      question_evaluations: qEvals,
      created_at: String(app.created_at),
    };
  });

  const passedGate = candidates.filter(
    (c) => c.match_score >= PASS_GATE_THRESHOLD
  ).length;
  const completedVer = candidates.filter(
    (c) => c.assessment_status === "graded"
  ).length;
  const shortlisted = candidates.filter((c) => c.stage === "Shortlisted").length;
  const avgFinal =
    candidates.length > 0
      ? Number(
          (
            candidates.reduce((s, c) => s + c.final_score, 0) /
            candidates.length
          ).toFixed(1)
        )
      : 0;

  return {
    job_id: String(job.id),
    job_title: String(job.title),
    company_name: String(job.company_name),
    summary: {
      total_applied: candidates.length,
      passed_cv_gate: passedGate,
      completed_verification: completedVer,
      shortlisted_count: shortlisted,
      avg_final_score: avgFinal,
    },
    candidates,
  };
}

export async function handleSemanticSearch(
  authHeader: string | null,
  jobId: string,
  body: { query?: string; limit?: number },
  cookieHeader?: string | null
): Promise<SemanticSearchMatch[]> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;

  const query = (body.query ?? "").trim();
  if (query.length < 3) {
    throw new HttpError(400, "Query must be at least 3 characters.");
  }
  const limit = Math.min(50, Math.max(1, Number(body.limit ?? 10)));

  if (ctx.mode === "local") {
    requireMemoryJobOwner(ctx.store, jobId, employer.id);
    const { vector: queryVec, usage } = await generateEmbedding(
      query,
      "RETRIEVAL_QUERY"
    );
    recordMemoryTrace(ctx.store, {
      employer_id: employer.id,
      operation: "semantic_search",
      model: usage.model,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      latency_ms: usage.latency_ms,
    });

    const matches: SemanticSearchMatch[] = Array.from(
      ctx.store.applications.values()
    )
      .filter((a) => a.job_id === jobId)
      .map((app) => {
        const sim = Number(
          (
            Math.max(0, cosineSimilarity(queryVec, app.resume_embedding)) * 100
          ).toFixed(1)
        );
        return {
          application_id: app.id,
          candidate_name: app.candidate_name,
          candidate_email: app.candidate_email,
          stage: app.stage,
          query_similarity: sim,
          match_score: app.match_score,
          technical_score: app.technical_score,
          final_score: app.final_score,
        };
      });

    matches.sort(
      (a, b) =>
        b.query_similarity - a.query_similarity || b.final_score - a.final_score
    );
    return matches.slice(0, limit);
  }

  const { supabase } = ctx;
  await requireSupabaseJobOwner(supabase, jobId, employer.id);

  const { vector: queryVec, usage } = await generateEmbedding(
    query,
    "RETRIEVAL_QUERY"
  );
  await recordSupabaseTrace(supabase, {
    employer_id: employer.id,
    job_id: jobId,
    operation: "semantic_search",
    model: usage.model,
    prompt_tokens: usage.prompt_tokens,
    completion_tokens: usage.completion_tokens,
    latency_ms: usage.latency_ms,
  });

  const { data: appRows } = await supabase
    .from("applications")
    .select(
      "id, candidate_name, candidate_email, stage, resume_embedding, match_score, technical_score, final_score"
    )
    .eq("job_id", jobId);

  const matches: SemanticSearchMatch[] = (appRows ?? []).map((row) => {
    const emb = parsePgvector(row.resume_embedding);
    const sim = emb
      ? Number(
          (Math.max(0, cosineSimilarity(queryVec, emb)) * 100).toFixed(1)
        )
      : 0;
    return {
      application_id: String(row.id),
      candidate_name: String(row.candidate_name),
      candidate_email: String(row.candidate_email),
      stage: row.stage as ApplicationStage,
      query_similarity: sim,
      match_score: Number(row.match_score ?? 0),
      technical_score: Number(row.technical_score ?? 0),
      final_score: Number(row.final_score ?? 0),
    };
  });

  matches.sort(
    (a, b) =>
      b.query_similarity - a.query_similarity || b.final_score - a.final_score
  );
  return matches.slice(0, limit);
}

export async function handleExportCsv(
  authHeader: string | null,
  jobId: string,
  cookieHeader?: string | null
): Promise<string> {
  const board = await handleJobLeaderboard(authHeader, jobId, cookieHeader);
  const header = [
    "Candidate Name",
    "Email",
    "Stage",
    "Final Score",
    "CV Match Score",
    "Live Technical Score",
    "Semantic Similarity %",
    "Years Experience",
    "Tab Switches",
    "Paste Bursts",
    "Overtime Flagged",
    "Core Skills",
  ]
    .map(escapeCsvCell)
    .join(",");

  const rows = board.candidates.map((c) =>
    [
      c.candidate_name,
      c.candidate_email,
      c.stage,
      c.final_score,
      c.match_score,
      c.technical_score,
      c.semantic_similarity,
      c.years_of_experience,
      c.tab_switches,
      c.paste_burst_count,
      c.overtime_flagged,
      c.extracted_skills.join(", "),
    ]
      .map(escapeCsvCell)
      .join(",")
  );
  return [header, ...rows].join("\n");
}

export async function handleApplyToJob(
  jobId: string,
  formData: FormData
): Promise<ApplicationApplyResult> {
  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    throw new HttpError(400, "Please upload your PDF or DOCX resume.");
  }
  const candidateName = String(formData.get("candidate_name") ?? "");
  const candidateEmail = String(formData.get("candidate_email") ?? "");
  const rawLinkedinUrl = String(formData.get("linkedin_github_url") ?? "");
  const safeLinkedinUrl = rawLinkedinUrl.trim()
    ? sanitizeExternalUrl(rawLinkedinUrl)
    : null;
  if (rawLinkedinUrl.trim() && !safeLinkedinUrl) {
    throw new HttpError(
      400,
      "Portfolio or LinkedIn/GitHub URL must start with http:// or https://."
    );
  }

  const fileBytes = Buffer.from(await fileEntry.arrayBuffer());
  let extracted: { rawText: string; fileExt: "pdf" | "docx"; canonicalMime: string };
  try {
    extracted = extractResumeDocument(
      fileEntry.name,
      fileEntry.type,
      fileBytes
    );
  } catch (err) {
    if (err instanceof ResumeValidationError) {
      throw new HttpError(err.status, err.message);
    }
    throw err;
  }

  const supabase = getSupabaseAdminClient();
  const cfg = getSupabaseServerConfig();

  if (supabase && cfg) {
    const { data: job } = await supabase
      .from("jobs")
      .select("*")
      .eq("id", jobId)
      .maybeSingle();
    if (!job || !job.is_active) {
      throw new HttpError(404, "Job not found or currently paused.");
    }

    const { data: empRow } = await supabase
      .from("employers")
      .select("id, company_name, plan_tier, screenings_used, max_screenings")
      .eq("id", job.employer_id)
      .maybeSingle();
    if (!empRow) {
      throw new HttpError(404, "Employer workspace not found.");
    }

    const screeningsUsed = Number(empRow.screenings_used ?? 0);
    const maxScreenings = Number(empRow.max_screenings ?? 15);
    if (empRow.plan_tier === "free_pilot" && screeningsUsed >= maxScreenings) {
      throw new HttpError(
        402,
        "This employer's Free Pilot screening quota (15 candidates) has been reached. The employer must upgrade to Veltrix Pro to accept additional screenings."
      );
    }

    const normalizedFormEmail = candidateEmail.trim().toLowerCase();
    if (normalizedFormEmail) {
      const { data: dup } = await supabase
        .from("applications")
        .select("id")
        .eq("job_id", jobId)
        .eq("candidate_email", normalizedFormEmail)
        .maybeSingle();
      if (dup) {
        throw new HttpError(
          409,
          "An application with this email has already been submitted for this role."
        );
      }
    }

    const evalRes = await evaluateResume({
      resumeText: extracted.rawText,
      jobTitle: String(job.title),
      jobDescription: String(job.description),
      requiredSkills: (job.required_skills as string[]) ?? [],
    });

    const resolvedEmail =
      normalizedFormEmail || evalRes.data.email.trim().toLowerCase();
    if (!resolvedEmail || !resolvedEmail.includes("@")) {
      throw new HttpError(
        400,
        "Please enter your email address in the application form."
      );
    }

    if (!normalizedFormEmail) {
      const { data: dup2 } = await supabase
        .from("applications")
        .select("id")
        .eq("job_id", jobId)
        .eq("candidate_email", resolvedEmail)
        .maybeSingle();
      if (dup2) {
        throw new HttpError(
          409,
          "An application with this email has already been submitted for this role."
        );
      }
    }

    const resolvedName =
      candidateName.trim() || evalRes.data.full_name.trim() || "Candidate";
    const embedRes = await generateEmbedding(
      extracted.rawText,
      "RETRIEVAL_DOCUMENT"
    );
    const jobVec = parsePgvector(job.job_embedding);
    const cosSim = jobVec ? cosineSimilarity(jobVec, embedRes.vector) : 0;
    const { similarityPct, hybridMatchScore } = computeHybridMatchScore(
      evalRes.data.rubric_score,
      cosSim
    );

    const storagePath = `${jobId}/${crypto.randomUUID()}.${extracted.fileExt}`;
    await supabase.storage
      .from(cfg.bucket)
      .upload(storagePath, fileBytes, {
        contentType: extracted.canonicalMime,
        upsert: false,
      });

    const jobGateThreshold = clampPassThreshold(
      (job as Record<string, unknown>).pass_threshold
    );
    const jobTimeLimitSeconds =
      clampAssessmentMinutes((job as Record<string, unknown>).assessment_minutes) *
      60;
    const qualified = hybridMatchScore >= jobGateThreshold;
    const stage: ApplicationStage = qualified ? "Testing" : "Applied";
    let totalLatency = evalRes.usage.latency_ms + embedRes.usage.latency_ms;

    let questions: TechnicalQuestionInternal[] = [];
    let qUsage = evalRes.usage;
    if (qualified) {
      const qRes = await generateAssessmentQuestions({
        jobTitle: String(job.title),
        requiredSkills: (job.required_skills as string[]) ?? [],
        strongestProject: evalRes.data.strongest_project,
        resumeText: extracted.rawText,
      });
      questions = qRes.questions;
      qUsage = qRes.usage;
      totalLatency += qRes.usage.latency_ms;
    }

    const { data: appRow, error: insErr } = await supabase
      .from("applications")
      .insert({
        job_id: jobId,
        candidate_name: resolvedName,
        candidate_email: resolvedEmail,
        linkedin_github_url: safeLinkedinUrl,
        resume_storage_path: storagePath,
        resume_text: extracted.rawText,
        years_of_experience: evalRes.data.years_of_experience,
        strongest_project: evalRes.data.strongest_project,
        education: evalRes.data.education,
        extracted_skills: evalRes.data.core_skills,
        extracted_profile: {
          strongest_project: evalRes.data.strongest_project,
          education: evalRes.data.education,
          years_of_experience: evalRes.data.years_of_experience,
        },
        resume_embedding: embedRes.vector,
        semantic_similarity: similarityPct,
        rubric_score: evalRes.data.rubric_score,
        match_score: hybridMatchScore,
        matched_strengths: evalRes.data.matched_strengths,
        missing_gaps: evalRes.data.missing_gaps,
        ai_reasoning_summary: evalRes.data.reasoning_summary,
        ai_latency_ms: totalLatency,
        technical_score: 0,
        final_score: Number((0.4 * hybridMatchScore).toFixed(1)),
        stage,
      })
      .select("id")
      .single();

    if (insErr || !appRow) {
      if (
        insErr?.message.toLowerCase().includes("duplicate") ||
        insErr?.message.toLowerCase().includes("unique")
      ) {
        throw new HttpError(
          409,
          "An application with this email has already been submitted for this role."
        );
      }
      throw new HttpError(500, "Could not save candidate application.");
    }

    const appId = String(appRow.id);
    const empId = String(job.employer_id);

    await recordSupabaseTrace(supabase, {
      employer_id: empId,
      job_id: jobId,
      application_id: appId,
      operation: "resume_eval",
      ...evalRes.usage,
    });
    await recordSupabaseTrace(supabase, {
      employer_id: empId,
      job_id: jobId,
      application_id: appId,
      operation: "resume_embedding",
      ...embedRes.usage,
    });

    if (qualified) {
      await supabase.from("assessments").insert({
        application_id: appId,
        questions,
        time_limit_seconds: jobTimeLimitSeconds,
        status: "pending",
      });
      await recordSupabaseTrace(supabase, {
        employer_id: empId,
        job_id: jobId,
        application_id: appId,
        operation: "question_gen",
        ...qUsage,
      });
    }

    await supabase
      .from("employers")
      .update({ screenings_used: screeningsUsed + 1 })
      .eq("id", empId);

    if (qualified) {
      void sendAssessmentInviteEmail({
        candidateEmail: resolvedEmail,
        candidateName: resolvedName,
        companyName: String(job.company_name),
        jobTitle: String(job.title),
        matchScore: hybridMatchScore,
        assessmentUrl: `/assessment/${appId}`,
      });
    }

    return {
      application_id: appId,
      job_id: jobId,
      candidate_name: resolvedName,
      stage,
      match_score: hybridMatchScore,
      semantic_similarity: similarityPct,
      rubric_score: evalRes.data.rubric_score,
      matched_strengths: evalRes.data.matched_strengths,
      missing_gaps: evalRes.data.missing_gaps,
      qualified_for_assessment: qualified,
      assessment_url: qualified ? `/assessment/${appId}` : null,
      ai_latency_ms: totalLatency,
    };
  }

  // In-memory mode
  const store = getMemoryStore();
  const job = store.jobs.get(jobId);
  if (!job || !job.is_active) {
    throw new HttpError(404, "Job not found or currently paused.");
  }
  const emp = store.employers.get(job.employer_id);
  if (
    emp &&
    emp.plan_tier === "free_pilot" &&
    emp.screenings_used >= emp.max_screenings
  ) {
    throw new HttpError(
      402,
      "This employer's Free Pilot screening quota (15 candidates) has been reached. The employer must upgrade to Veltrix Pro to accept additional screenings."
    );
  }

  const normalizedFormEmail = candidateEmail.trim().toLowerCase();
  if (normalizedFormEmail) {
    for (const app of store.applications.values()) {
      if (
        app.job_id === jobId &&
        app.candidate_email.toLowerCase() === normalizedFormEmail
      ) {
        throw new HttpError(
          409,
          "An application with this email has already been submitted for this role."
        );
      }
    }
  }

  const evalRes = await evaluateResume({
    resumeText: extracted.rawText,
    jobTitle: job.title,
    jobDescription: job.description,
    requiredSkills: job.required_skills,
  });

  const resolvedEmail =
    normalizedFormEmail || evalRes.data.email.trim().toLowerCase();
  if (!resolvedEmail || !resolvedEmail.includes("@")) {
    throw new HttpError(
      400,
      "Please enter your email address in the application form."
    );
  }

  if (!normalizedFormEmail) {
    for (const app of store.applications.values()) {
      if (
        app.job_id === jobId &&
        app.candidate_email.toLowerCase() === resolvedEmail
      ) {
        throw new HttpError(
          409,
          "An application with this email has already been submitted for this role."
        );
      }
    }
  }

  const resolvedName =
    candidateName.trim() || evalRes.data.full_name.trim() || "Candidate";
  const embedRes = await generateEmbedding(
    extracted.rawText,
    "RETRIEVAL_DOCUMENT"
  );
  const cosSim = cosineSimilarity(job.job_embedding, embedRes.vector);
  const { similarityPct, hybridMatchScore } = computeHybridMatchScore(
    evalRes.data.rubric_score,
    cosSim
  );

  const jobGateThreshold = clampPassThreshold(job.pass_threshold);
  const jobTimeLimitSeconds =
    clampAssessmentMinutes(job.assessment_minutes) * 60;
  const qualified = hybridMatchScore >= jobGateThreshold;
  const stage: ApplicationStage = qualified ? "Testing" : "Applied";
  let totalLatency = evalRes.usage.latency_ms + embedRes.usage.latency_ms;

  const appId = crypto.randomUUID();
  let questions: TechnicalQuestionInternal[] = [];
  if (qualified) {
    const qRes = await generateAssessmentQuestions({
      jobTitle: job.title,
      requiredSkills: job.required_skills,
      strongestProject: evalRes.data.strongest_project,
      resumeText: extracted.rawText,
    });
    questions = qRes.questions;
    totalLatency += qRes.usage.latency_ms;
    recordMemoryTrace(store, {
      employer_id: job.employer_id,
      operation: "question_gen",
      ...qRes.usage,
    });
  }

  recordMemoryTrace(store, {
    employer_id: job.employer_id,
    operation: "resume_eval",
    ...evalRes.usage,
  });
  recordMemoryTrace(store, {
    employer_id: job.employer_id,
    operation: "resume_embedding",
    ...embedRes.usage,
  });

  store.applications.set(appId, {
    id: appId,
    job_id: jobId,
    candidate_name: resolvedName,
    candidate_email: resolvedEmail,
    linkedin_github_url: safeLinkedinUrl,
    resume_storage_path: null,
    resume_text: extracted.rawText,
    years_of_experience: evalRes.data.years_of_experience,
    strongest_project: evalRes.data.strongest_project,
    education: evalRes.data.education,
    extracted_skills: evalRes.data.core_skills,
    resume_embedding: embedRes.vector,
    semantic_similarity: similarityPct,
    rubric_score: evalRes.data.rubric_score,
    match_score: hybridMatchScore,
    technical_score: 0,
    final_score: Number((0.4 * hybridMatchScore).toFixed(1)),
    matched_strengths: evalRes.data.matched_strengths,
    missing_gaps: evalRes.data.missing_gaps,
    ai_reasoning_summary: evalRes.data.reasoning_summary,
    ai_latency_ms: totalLatency,
    stage,
    created_at: new Date().toISOString(),
  });

  if (emp) {
    emp.screenings_used += 1;
  }

  if (qualified) {
    store.assessments.set(appId, {
      application_id: appId,
      questions,
      answers: [],
      question_evaluations: [],
      sandbox_language: "python",
      sandbox_code: null,
      sandbox_output: null,
      assessment_started_at: null,
      submitted_at: null,
      time_limit_seconds: jobTimeLimitSeconds,
      time_taken_seconds: null,
      tab_switches: 0,
      paste_burst_count: 0,
      overtime_flagged: false,
      technical_score: 0,
      grading_feedback: null,
      status: "pending",
    });
  }

  if (qualified) {
    void sendAssessmentInviteEmail({
      candidateEmail: resolvedEmail,
      candidateName: resolvedName,
      companyName: job.company_name,
      jobTitle: job.title,
      matchScore: hybridMatchScore,
      assessmentUrl: `/assessment/${appId}`,
    });
  }

  return {
    application_id: appId,
    job_id: jobId,
    candidate_name: resolvedName,
    stage,
    match_score: hybridMatchScore,
    semantic_similarity: similarityPct,
    rubric_score: evalRes.data.rubric_score,
    matched_strengths: evalRes.data.matched_strengths,
    missing_gaps: evalRes.data.missing_gaps,
    qualified_for_assessment: qualified,
    assessment_url: qualified ? `/assessment/${appId}` : null,
    ai_latency_ms: totalLatency,
  };
}

export async function handleResumeSignedUrl(
  authHeader: string | null,
  applicationId: string,
  cookieHeader?: string | null
): Promise<SignedUrlResponse> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  if (ctx.mode === "local") {
    const app = ctx.store.applications.get(applicationId);
    if (!app) throw new HttpError(404, "Application not found.");
    requireMemoryJobOwner(ctx.store, app.job_id, ctx.employer.id);
    throw new HttpError(404, "No binary resume file stored in local preview mode.");
  }

  const cfg = getSupabaseServerConfig();
  if (!cfg) {
    throw new HttpError(401, "Authentication required.");
  }

  const { data: app } = await ctx.supabase
    .from("applications")
    .select("id, job_id, resume_storage_path")
    .eq("id", applicationId)
    .maybeSingle();

  if (!app) throw new HttpError(404, "Application not found.");
  await requireSupabaseJobOwner(
    ctx.supabase,
    String(app.job_id),
    ctx.employer.id
  );

  const path = app.resume_storage_path as string | null;
  if (!path) {
    throw new HttpError(404, "No resume file attached to this application.");
  }
  const { data: signedData } = await ctx.supabase.storage
    .from(cfg.bucket)
    .createSignedUrl(path, 60);
  if (!signedData?.signedUrl) {
    throw new HttpError(500, "Failed to generate signed resume download URL.");
  }
  return { signed_url: signedData.signedUrl, expires_in_seconds: 60 };
}

export async function handleUpdateStage(
  authHeader: string | null,
  applicationId: string,
  stage: ApplicationStage | string,
  cookieHeader?: string | null
): Promise<{ application_id: string; stage: ApplicationStage }> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  requireRole(ctx.employer, "owner", "recruiter");
  const validStage = assertValidStage(String(stage));

  if (ctx.mode === "local") {
    const app = ctx.store.applications.get(applicationId);
    if (!app) throw new HttpError(404, "Application not found.");
    requireMemoryJobOwner(ctx.store, app.job_id, ctx.employer.id);
    const prevStage = app.stage;
    app.stage = validStage;
    await recordAuditEvent(ctx, {
      action: "candidate.stage_changed",
      entity_type: "application",
      entity_id: applicationId,
      summary: `Moved ${app.candidate_name} from ${prevStage} to ${validStage}.`,
    });
    return { application_id: applicationId, stage: validStage };
  }

  const { data: app } = await ctx.supabase
    .from("applications")
    .select("id, job_id, candidate_name, stage")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) throw new HttpError(404, "Application not found.");
  await requireSupabaseJobOwner(
    ctx.supabase,
    String(app.job_id),
    ctx.employer.id
  );

  await ctx.supabase
    .from("applications")
    .update({ stage: validStage })
    .eq("id", applicationId);

  await recordAuditEvent(ctx, {
    action: "candidate.stage_changed",
    entity_type: "application",
    entity_id: applicationId,
    summary: `Moved ${String(app.candidate_name)} from ${String(app.stage)} to ${validStage}.`,
  });

  return { application_id: applicationId, stage: validStage };
}

export async function handleListNotes(
  authHeader: string | null,
  applicationId: string,
  cookieHeader?: string | null
): Promise<ApplicationNote[]> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);

  if (ctx.mode === "local") {
    const app = ctx.store.applications.get(applicationId);
    if (!app) throw new HttpError(404, "Application not found.");
    requireMemoryJobOwner(ctx.store, app.job_id, ctx.employer.id);
    return ctx.store.notes.get(applicationId) ?? [];
  }

  const { data: app } = await ctx.supabase
    .from("applications")
    .select("id, job_id")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) throw new HttpError(404, "Application not found.");
  await requireSupabaseJobOwner(
    ctx.supabase,
    String(app.job_id),
    ctx.employer.id
  );

  const { data: rows } = await ctx.supabase
    .from("application_notes")
    .select("id, application_id, author_email, note, created_at")
    .eq("application_id", applicationId)
    .order("created_at", { ascending: false });

  return (rows ?? []).map((r) => ({
    id: String(r.id),
    application_id: String(r.application_id),
    author_email: String(r.author_email),
    note: String(r.note),
    created_at: String(r.created_at),
  }));
}

export async function handleAddNote(
  authHeader: string | null,
  applicationId: string,
  note: string,
  cookieHeader?: string | null
): Promise<ApplicationNote> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const cleaned = note.trim();
  if (cleaned.length < 2) {
    throw new HttpError(400, "Note must be at least 2 characters.");
  }

  if (ctx.mode === "local") {
    const app = ctx.store.applications.get(applicationId);
    if (!app) throw new HttpError(404, "Application not found.");
    requireMemoryJobOwner(ctx.store, app.job_id, ctx.employer.id);
    const created: ApplicationNote = {
      id: crypto.randomUUID(),
      application_id: applicationId,
      author_email: ctx.employer.actor_email,
      note: cleaned,
      created_at: new Date().toISOString(),
    };
    const existing = ctx.store.notes.get(applicationId) ?? [];
    ctx.store.notes.set(applicationId, [created, ...existing]);
    await recordAuditEvent(ctx, {
      action: "candidate.note_added",
      entity_type: "application",
      entity_id: applicationId,
      summary: `Added evaluation note for ${app.candidate_name}.`,
    });
    return created;
  }

  const { data: app } = await ctx.supabase
    .from("applications")
    .select("id, job_id, candidate_name")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) throw new HttpError(404, "Application not found.");
  await requireSupabaseJobOwner(
    ctx.supabase,
    String(app.job_id),
    ctx.employer.id
  );

  const { data: row, error } = await ctx.supabase
    .from("application_notes")
    .insert({
      application_id: applicationId,
      employer_id: ctx.employer.id,
      author_email: ctx.employer.actor_email,
      note: cleaned,
    })
    .select("*")
    .single();

  if (error || !row) {
    throw new HttpError(500, "Could not save team note.");
  }

  await recordAuditEvent(ctx, {
    action: "candidate.note_added",
    entity_type: "application",
    entity_id: applicationId,
    summary: `Added evaluation note for ${String(app.candidate_name)}.`,
  });

  return {
    id: String(row.id),
    application_id: String(row.application_id),
    author_email: String(row.author_email),
    note: String(row.note),
    created_at: String(row.created_at),
  };
}

export async function handleGetAssessment(
  applicationId: string
): Promise<AssessmentLobbyData> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { data: app } = await supabase
      .from("applications")
      .select("id, job_id, candidate_name, match_score, final_score, stage")
      .eq("id", applicationId)
      .maybeSingle();
    if (!app) throw new HttpError(404, "Assessment not found.");

    const { data: job } = await supabase
      .from("jobs")
      .select("id, employer_id, title, company_name, calendly_url")
      .eq("id", app.job_id)
      .maybeSingle();

    const { data: assess } = await supabase
      .from("assessments")
      .select("*")
      .eq("application_id", applicationId)
      .maybeSingle();

    if (!job || !assess) {
      throw new HttpError(404, "Assessment is unavailable for this application.");
    }

    const limit = Number(
      assess.time_limit_seconds ?? ASSESSMENT_TIME_LIMIT_SECONDS
    );
    const startedAt = (assess.assessment_started_at as string | null) ?? null;
    const statusVal = String(assess.status);
    const remaining =
      statusVal === "submitted" || statusVal === "graded"
        ? 0
        : computeRemainingSeconds(startedAt, limit);

    return {
      application_id: applicationId,
      candidate_name: String(app.candidate_name),
      job_title: String(job.title),
      company_name: String(job.company_name),
      status: statusVal,
      time_limit_seconds: limit,
      remaining_seconds: remaining,
      assessment_started_at: startedAt,
      tab_switches: Number(assess.tab_switches ?? 0),
      paste_burst_count: Number(assess.paste_burst_count ?? 0),
      questions:
        statusVal === "in_progress"
          ? sanitizeQuestions(
              (assess.questions as Array<{ id: number; question: string }>) ?? []
            )
          : [],
      technical_score:
        statusVal === "graded" ? Number(assess.technical_score ?? 0) : null,
      final_score:
        statusVal === "graded" ? Number(app.final_score ?? 0) : null,
      sandbox_language: (assess.sandbox_language as string | null) ?? "python",
      sandbox_code: (assess.sandbox_code as string | null) ?? null,
      sandbox_output: (assess.sandbox_output as string | null) ?? null,
    };
  }

  const store = getMemoryStore();
  const app = store.applications.get(applicationId);
  const assess = store.assessments.get(applicationId);
  const job = app ? store.jobs.get(app.job_id) : undefined;
  if (!app || !assess || !job) {
    throw new HttpError(404, "Assessment not found.");
  }

  const remaining =
    assess.status === "submitted" || assess.status === "graded"
      ? 0
      : computeRemainingSeconds(
          assess.assessment_started_at,
          assess.time_limit_seconds
        );

  return {
    application_id: applicationId,
    candidate_name: app.candidate_name,
    job_title: job.title,
    company_name: job.company_name,
    status: assess.status,
    time_limit_seconds: assess.time_limit_seconds,
    remaining_seconds: remaining,
    assessment_started_at: assess.assessment_started_at,
    tab_switches: assess.tab_switches,
    paste_burst_count: assess.paste_burst_count,
    questions:
      assess.status === "in_progress"
        ? sanitizeQuestions(assess.questions)
        : [],
    technical_score:
      assess.status === "graded" ? assess.technical_score : null,
    final_score: assess.status === "graded" ? app.final_score : null,
    sandbox_language: assess.sandbox_language,
    sandbox_code: assess.sandbox_code,
    sandbox_output: assess.sandbox_output,
  };
}

export async function handleStartAssessment(
  applicationId: string
): Promise<AssessmentStartData> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { data: assess } = await supabase
      .from("assessments")
      .select("*")
      .eq("application_id", applicationId)
      .maybeSingle();
    if (!assess) {
      throw new HttpError(404, "Assessment is unavailable for this application.");
    }
    if (assess.status === "submitted" || assess.status === "graded") {
      throw new HttpError(
        400,
        "This verification assessment has already been submitted."
      );
    }

    const limit = Number(
      assess.time_limit_seconds ?? ASSESSMENT_TIME_LIMIT_SECONDS
    );
    let startedAt = (assess.assessment_started_at as string | null) ?? null;
    if (!startedAt) {
      startedAt = new Date().toISOString();
      await supabase
        .from("assessments")
        .update({ assessment_started_at: startedAt, status: "in_progress" })
        .eq("application_id", applicationId);
    }

    return {
      application_id: applicationId,
      status: "in_progress",
      assessment_started_at: startedAt,
      time_limit_seconds: limit,
      remaining_seconds: computeRemainingSeconds(startedAt, limit),
      questions: sanitizeQuestions(
        (assess.questions as Array<{ id: number; question: string }>) ?? []
      ),
    };
  }

  const store = getMemoryStore();
  const assess = store.assessments.get(applicationId);
  if (!assess) {
    throw new HttpError(404, "Assessment is unavailable for this application.");
  }
  if (assess.status === "submitted" || assess.status === "graded") {
    throw new HttpError(
      400,
      "This verification assessment has already been submitted."
    );
  }
  if (!assess.assessment_started_at) {
    assess.assessment_started_at = new Date().toISOString();
    assess.status = "in_progress";
  }
  return {
    application_id: applicationId,
    status: "in_progress",
    assessment_started_at: assess.assessment_started_at,
    time_limit_seconds: assess.time_limit_seconds,
    remaining_seconds: computeRemainingSeconds(
      assess.assessment_started_at,
      assess.time_limit_seconds
    ),
    questions: sanitizeQuestions(assess.questions),
  };
}

export async function handleTelemetry(
  applicationId: string,
  body: { tab_switches?: number; paste_burst_count?: number }
): Promise<{ tab_switches: number; paste_burst_count: number }> {
  const incomingTabs = Math.max(0, Number(body.tab_switches ?? 0));
  const incomingPastes = Math.max(0, Number(body.paste_burst_count ?? 0));

  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { data: assess } = await supabase
      .from("assessments")
      .select("status, tab_switches, paste_burst_count")
      .eq("application_id", applicationId)
      .maybeSingle();
    if (!assess) throw new HttpError(404, "Assessment not found.");
    if (assess.status !== "in_progress") {
      return {
        tab_switches: Number(assess.tab_switches ?? 0),
        paste_burst_count: Number(assess.paste_burst_count ?? 0),
      };
    }
    const nextTabs = Math.max(Number(assess.tab_switches ?? 0), incomingTabs);
    const nextPastes = Math.max(
      Number(assess.paste_burst_count ?? 0),
      incomingPastes
    );
    await supabase
      .from("assessments")
      .update({ tab_switches: nextTabs, paste_burst_count: nextPastes })
      .eq("application_id", applicationId);
    return { tab_switches: nextTabs, paste_burst_count: nextPastes };
  }

  const store = getMemoryStore();
  const assess = store.assessments.get(applicationId);
  if (!assess) throw new HttpError(404, "Assessment not found.");
  if (assess.status === "in_progress") {
    assess.tab_switches = Math.max(assess.tab_switches, incomingTabs);
    assess.paste_burst_count = Math.max(
      assess.paste_burst_count,
      incomingPastes
    );
  }
  return {
    tab_switches: assess.tab_switches,
    paste_burst_count: assess.paste_burst_count,
  };
}

export async function handleRunCode(
  applicationId: string,
  body: { language?: string; code?: string }
): Promise<CodeExecutionResult> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const { data: assess } = await supabase
      .from("assessments")
      .select("status")
      .eq("application_id", applicationId)
      .maybeSingle();
    if (!assess) throw new HttpError(404, "Assessment not found.");
    if (assess.status !== "in_progress") {
      throw new HttpError(400, "Assessment must be active to run sandbox code.");
    }
  } else {
    const assess = getMemoryStore().assessments.get(applicationId);
    if (!assess) throw new HttpError(404, "Assessment not found.");
    if (assess.status !== "in_progress") {
      throw new HttpError(400, "Assessment must be active to run sandbox code.");
    }
  }

  let result: CodeExecutionResult;
  try {
    result = await executeCandidateCode(
      body.language ?? "python",
      body.code ?? ""
    );
  } catch (err) {
    if (err instanceof SandboxValidationError) {
      throw new HttpError(err.status, err.message);
    }
    throw err;
  }

  if (supabase) {
    await supabase
      .from("assessments")
      .update({
        sandbox_language: result.language,
        sandbox_code: (body.code ?? "").trim(),
        sandbox_output: result.stderr || result.stdout,
      })
      .eq("application_id", applicationId);
  } else {
    const assess = getMemoryStore().assessments.get(applicationId);
    if (assess) {
      assess.sandbox_language = result.language;
      assess.sandbox_code = (body.code ?? "").trim();
      assess.sandbox_output = result.stderr || result.stdout;
    }
  }

  return result;
}

export async function handleSubmitAssessment(
  applicationId: string,
  body: {
    answers?: Array<{ question_id: number; answer: string }>;
    tab_switches?: number;
    paste_burst_count?: number;
    sandbox_language?: string | null;
    sandbox_code?: string | null;
    sandbox_output?: string | null;
  }
): Promise<AssessmentSubmitResult> {
  const answers = body.answers ?? [];
  const supabase = getSupabaseAdminClient();

  if (supabase) {
    const { data: app } = await supabase
      .from("applications")
      .select("id, job_id, candidate_name, match_score")
      .eq("id", applicationId)
      .maybeSingle();
    const { data: assess } = await supabase
      .from("assessments")
      .select("*")
      .eq("application_id", applicationId)
      .maybeSingle();
    const job = app
      ? (
          await supabase
            .from("jobs")
            .select("id, employer_id, title, calendly_url")
            .eq("id", app.job_id)
            .maybeSingle()
        ).data
      : null;

    if (!app || !assess || !job) {
      throw new HttpError(404, "Assessment not found.");
    }
    if (assess.status === "submitted" || assess.status === "graded") {
      throw new HttpError(400, "Assessment has already been submitted.");
    }
    if (!assess.assessment_started_at) {
      throw new HttpError(
        400,
        "Assessment must be started before submitting answers."
      );
    }

    const nowDt = new Date();
    const startedMs = new Date(String(assess.assessment_started_at)).getTime();
    const limitSeconds = Number(
      assess.time_limit_seconds ?? ASSESSMENT_TIME_LIMIT_SECONDS
    );
    const timeTaken = Math.max(0, Math.floor((nowDt.getTime() - startedMs) / 1000));
    if (timeTaken > limitSeconds + 180) {
      throw new HttpError(
        400,
        "Submission window expired beyond the allowed server grace period."
      );
    }

    const overtimeFlagged =
      timeTaken > limitSeconds + ASSESSMENT_GRACE_SECONDS;
    const tabSwitches = Math.max(
      Number(assess.tab_switches ?? 0),
      Number(body.tab_switches ?? 0)
    );
    const pasteBursts = Math.max(
      Number(assess.paste_burst_count ?? 0),
      Number(body.paste_burst_count ?? 0)
    );

    const { data: gradeData, usage } = await gradeAssessment({
      jobTitle: String(job.title),
      questions: (assess.questions as TechnicalQuestionInternal[]) ?? [],
      answers,
    });

    let feedback = gradeData.grading_feedback.trim();
    if (overtimeFlagged) {
      feedback = `[Overtime submission flagged: ${timeTaken}s] ${feedback}`;
    }

    const techScore = gradeData.technical_score;
    const finalScore = computeFinalScore(
      Number(app.match_score ?? 0),
      techScore
    );

    const updates: Record<string, unknown> = {
      answers,
      question_evaluations: gradeData.question_evaluations,
      submitted_at: nowDt.toISOString(),
      time_taken_seconds: timeTaken,
      tab_switches: tabSwitches,
      paste_burst_count: pasteBursts,
      overtime_flagged: overtimeFlagged,
      technical_score: techScore,
      grading_feedback: feedback,
      ai_latency_ms: usage.latency_ms,
      status: "graded",
    };
    if (body.sandbox_code) {
      updates.sandbox_language = body.sandbox_language || "python";
      updates.sandbox_code = body.sandbox_code;
      if (body.sandbox_output) updates.sandbox_output = body.sandbox_output;
    }

    await supabase
      .from("assessments")
      .update(updates)
      .eq("application_id", applicationId);

    await supabase
      .from("applications")
      .update({
        technical_score: techScore,
        final_score: finalScore,
        stage: "Completed",
      })
      .eq("id", applicationId);

    await recordSupabaseTrace(supabase, {
      employer_id: String(job.employer_id),
      job_id: String(job.id),
      application_id: applicationId,
      operation: "assessment_grade",
      ...usage,
    });

    let autoBookingUrl: string | null = null;
    if (finalScore >= 80 || finalScore >= 85) {
      const { data: empRow } = await supabase
        .from("employers")
        .select("email, company_name, calendly_url")
        .eq("id", job.employer_id)
        .maybeSingle();

      if (finalScore >= 80) {
        const rawCal = job.calendly_url || empRow?.calendly_url;
        if (rawCal && String(rawCal).trim()) {
          autoBookingUrl = sanitizeExternalUrl(String(rawCal));
        }
      }
      if (finalScore >= 85 && empRow?.email) {
        void sendShortlistAlertEmail({
          employerEmail: String(empRow.email),
          companyName: String(empRow.company_name ?? "VeltrixHire"),
          jobTitle: String(job.title),
          candidateName: String(app.candidate_name),
          finalScore,
          technicalScore: techScore,
        });
      }
    }

    return {
      application_id: applicationId,
      status: "graded",
      technical_score: techScore,
      final_score: finalScore,
      overtime_flagged: overtimeFlagged,
      time_taken_seconds: timeTaken,
      tab_switches: tabSwitches,
      paste_burst_count: pasteBursts,
      ai_latency_ms: usage.latency_ms,
      auto_booking_url: autoBookingUrl,
    };
  }

  // In-memory mode
  const store = getMemoryStore();
  const app = store.applications.get(applicationId);
  const assess = store.assessments.get(applicationId);
  const job = app ? store.jobs.get(app.job_id) : undefined;
  if (!app || !assess || !job) {
    throw new HttpError(404, "Assessment not found.");
  }
  if (assess.status === "submitted" || assess.status === "graded") {
    throw new HttpError(400, "Assessment has already been submitted.");
  }
  if (!assess.assessment_started_at) {
    throw new HttpError(
      400,
      "Assessment must be started before submitting answers."
    );
  }

  const nowDt = new Date();
  const startedMs = new Date(assess.assessment_started_at).getTime();
  const timeTaken = Math.max(0, Math.floor((nowDt.getTime() - startedMs) / 1000));
  if (timeTaken > assess.time_limit_seconds + 180) {
    throw new HttpError(
      400,
      "Submission window expired beyond the allowed server grace period."
    );
  }

  const overtimeFlagged =
    timeTaken > assess.time_limit_seconds + ASSESSMENT_GRACE_SECONDS;
  const tabSwitches = Math.max(
    assess.tab_switches,
    Number(body.tab_switches ?? 0)
  );
  const pasteBursts = Math.max(
    assess.paste_burst_count,
    Number(body.paste_burst_count ?? 0)
  );

  const { data: gradeData, usage } = await gradeAssessment({
    jobTitle: job.title,
    questions: assess.questions,
    answers,
  });

  let feedback = gradeData.grading_feedback.trim();
  if (overtimeFlagged) {
    feedback = `[Overtime submission flagged: ${timeTaken}s] ${feedback}`;
  }

  const techScore = gradeData.technical_score;
  const finalScore = computeFinalScore(app.match_score, techScore);

  assess.answers = answers;
  assess.question_evaluations = gradeData.question_evaluations;
  assess.submitted_at = nowDt.toISOString();
  assess.time_taken_seconds = timeTaken;
  assess.tab_switches = tabSwitches;
  assess.paste_burst_count = pasteBursts;
  assess.overtime_flagged = overtimeFlagged;
  assess.technical_score = techScore;
  assess.grading_feedback = feedback;
  assess.status = "graded";
  if (body.sandbox_code !== undefined && body.sandbox_code !== null) {
    assess.sandbox_language = body.sandbox_language || "python";
    assess.sandbox_code = body.sandbox_code;
    if (body.sandbox_output !== undefined) {
      assess.sandbox_output = body.sandbox_output;
    }
  }

  app.technical_score = techScore;
  app.final_score = finalScore;
  app.stage = "Completed";

  recordMemoryTrace(store, {
    employer_id: job.employer_id,
    operation: "assessment_grade",
    ...usage,
  });

  const emp = store.employers.get(job.employer_id);
  const rawAutoBooking =
    finalScore >= 80 ? job.calendly_url || emp?.calendly_url || null : null;
  const autoBookingUrl = rawAutoBooking ? sanitizeExternalUrl(rawAutoBooking) : null;

  if (finalScore >= 85 && emp?.email) {
    void sendShortlistAlertEmail({
      employerEmail: emp.email,
      companyName: emp.company_name,
      jobTitle: job.title,
      candidateName: app.candidate_name,
      finalScore,
      technicalScore: techScore,
    });
  }

  return {
    application_id: applicationId,
    status: "graded",
    technical_score: techScore,
    final_score: finalScore,
    overtime_flagged: overtimeFlagged,
    time_taken_seconds: timeTaken,
    tab_switches: tabSwitches,
    paste_burst_count: pasteBursts,
    ai_latency_ms: usage.latency_ms,
    auto_booking_url: autoBookingUrl,
  };
}

export async function handleAnalyticsOverview(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<AnalyticsOverview> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;

  let jobsList: Array<{
    id: string;
    title: string;
    department: string;
    is_active: boolean;
    pass_threshold: number;
  }> = [];
  let appRows: Array<{
    id: string;
    job_id: string;
    match_score: number;
    technical_score: number;
    final_score: number;
    stage: string;
    flagged: boolean;
    assessed: boolean;
  }> = [];
  let traces: AITraceItem[] = [];

  if (ctx.mode === "local") {
    jobsList = Array.from(ctx.store.jobs.values())
      .filter((j) => j.employer_id === employer.id)
      .map((j) => ({
        id: j.id,
        title: j.title,
        department: j.department,
        is_active: j.is_active,
        pass_threshold: j.pass_threshold ?? PASS_GATE_THRESHOLD,
      }));
    const jobIds = new Set(jobsList.map((j) => j.id));
    appRows = Array.from(ctx.store.applications.values())
      .filter((a) => jobIds.has(a.job_id))
      .map((a) => {
        const assess = ctx.store.assessments.get(a.id);
        const assessed = Boolean(assess && assess.status === "graded");
        const flagged = Boolean(
          assess &&
            (assess.tab_switches > 0 ||
              assess.paste_burst_count > 0 ||
              assess.overtime_flagged)
        );
        return {
          id: a.id,
          job_id: a.job_id,
          match_score: a.match_score,
          technical_score: a.technical_score,
          final_score: a.final_score,
          stage: a.stage,
          flagged,
          assessed,
        };
      });
    traces = ctx.store.traces
      .filter((t) => t.employer_id === employer.id)
      .slice(0, 25)
      .map(({ employer_id: _eid, ...rest }) => {
        void _eid;
        return rest;
      });
  } else {
    const { supabase } = ctx;
    const { data: jobRows } = await supabase
      .from("jobs")
      .select("*")
      .eq("employer_id", employer.id);
    jobsList = (jobRows ?? []).map((j) => ({
      id: String(j.id),
      title: String(j.title),
      department: String(j.department ?? "Engineering"),
      is_active: Boolean(j.is_active),
      pass_threshold: Number(
        (j as Record<string, unknown>).pass_threshold ?? PASS_GATE_THRESHOLD
      ),
    }));
    const jobIds = jobsList.map((j) => j.id);

    if (jobIds.length > 0) {
      const { data } = await supabase
        .from("applications")
        .select("id, job_id, match_score, technical_score, final_score, stage")
        .in("job_id", jobIds);
      const appIds = (data ?? []).map((a) => String(a.id));
      const assessMap = new Map<
        string,
        { status: string; tab_switches: number; paste_burst_count: number; overtime_flagged: boolean }
      >();
      if (appIds.length > 0) {
        const { data: assessRows } = await supabase
          .from("assessments")
          .select("application_id, status, tab_switches, paste_burst_count, overtime_flagged")
          .in("application_id", appIds);
        for (const r of assessRows ?? []) {
          assessMap.set(String(r.application_id), {
            status: String(r.status),
            tab_switches: Number(r.tab_switches ?? 0),
            paste_burst_count: Number(r.paste_burst_count ?? 0),
            overtime_flagged: Boolean(r.overtime_flagged),
          });
        }
      }

      appRows = (data ?? []).map((a) => {
        const assess = assessMap.get(String(a.id));
        const assessed = Boolean(assess && assess.status === "graded");
        const flagged = Boolean(
          assess &&
            (assess.tab_switches > 0 ||
              assess.paste_burst_count > 0 ||
              assess.overtime_flagged)
        );
        return {
          id: String(a.id),
          job_id: String(a.job_id),
          match_score: Number(a.match_score ?? 0),
          technical_score: Number(a.technical_score ?? 0),
          final_score: Number(a.final_score ?? 0),
          stage: String(a.stage),
          flagged,
          assessed,
        };
      });
    }

    try {
      const { data } = await supabase
        .from("ai_traces")
        .select(
          "id, operation, model, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, latency_ms, status, created_at"
        )
        .eq("employer_id", employer.id)
        .order("created_at", { ascending: false })
        .limit(25);
      traces = (data ?? []).map((t) => ({
        id: String(t.id),
        operation: String(t.operation),
        model: String(t.model),
        prompt_tokens: Number(t.prompt_tokens ?? 0),
        completion_tokens: Number(t.completion_tokens ?? 0),
        total_tokens: Number(t.total_tokens ?? 0),
        estimated_cost_usd: Number(t.estimated_cost_usd ?? 0),
        latency_ms: Number(t.latency_ms ?? 0),
        status: String(t.status ?? "ok"),
        created_at: String(t.created_at),
      }));
    } catch {
      traces = [];
    }
  }

  const jobThresholdMap = new Map<string, number>(
    jobsList.map((j) => [j.id, j.pass_threshold])
  );
  const totalApps = appRows.length;
  const passedGate = appRows.filter(
    (a) => a.match_score >= (jobThresholdMap.get(a.job_id) ?? PASS_GATE_THRESHOLD)
  ).length;
  const completed = appRows.filter((a) =>
    ["Completed", "Shortlisted"].includes(a.stage)
  ).length;
  const shortlisted = appRows.filter((a) => a.stage === "Shortlisted").length;

  const assessedSessions = appRows.filter((a) => a.assessed);
  const flaggedSessionsCount = assessedSessions.filter((a) => a.flagged).length;
  const cleanSessionsCount = assessedSessions.length - flaggedSessionsCount;

  const jobBreakdown: JobAnalyticsBreakdown[] = jobsList.map((j) => {
    const apps = appRows.filter((a) => a.job_id === j.id);
    const avgJobFinal = apps.length
      ? Number(
          (
            apps.reduce((s, a) => s + a.final_score, 0) / apps.length
          ).toFixed(1)
        )
      : 0;
    return {
      job_id: j.id,
      title: j.title,
      department: j.department,
      is_active: j.is_active,
      total_applicants: apps.length,
      passed_cv_gate: apps.filter((a) => a.match_score >= j.pass_threshold).length,
      completed_assessments: apps.filter((a) =>
        ["Completed", "Shortlisted"].includes(a.stage)
      ).length,
      shortlisted_count: apps.filter((a) => a.stage === "Shortlisted").length,
      avg_final_score: avgJobFinal,
    };
  });

  const avgMatch = totalApps
    ? Number(
        (
          appRows.reduce((s, a) => s + a.match_score, 0) / totalApps
        ).toFixed(1)
      )
    : 0;
  const techList = appRows
    .map((a) => a.technical_score)
    .filter((n) => n > 0);
  const avgTech = techList.length
    ? Number(
        (techList.reduce((s, n) => s + n, 0) / techList.length).toFixed(1)
      )
    : 0;
  const avgFinal = totalApps
    ? Number(
        (
          appRows.reduce((s, a) => s + a.final_score, 0) / totalApps
        ).toFixed(1)
      )
    : 0;

  const buckets = [
    { label: "0-39", count: 0 },
    { label: "40-59", count: 0 },
    { label: "60-79", count: 0 },
    { label: "80-100", count: 0 },
  ];
  for (const a of appRows) {
    const sc = a.final_score;
    if (sc < 40) buckets[0].count += 1;
    else if (sc < 60) buckets[1].count += 1;
    else if (sc < 80) buckets[2].count += 1;
    else buckets[3].count += 1;
  }

  const totalTokens = traces.reduce((s, t) => s + t.total_tokens, 0);
  const totalCost = Number(
    traces.reduce((s, t) => s + t.estimated_cost_usd, 0).toFixed(6)
  );
  const avgLatency = traces.length
    ? Math.floor(
        traces.reduce((s, t) => s + t.latency_ms, 0) / traces.length
      )
    : 0;

  const langfuseEnabled = Boolean(
    process.env.LANGFUSE_PUBLIC_KEY?.trim() &&
      process.env.LANGFUSE_SECRET_KEY?.trim()
  );
  const e2bEnabled = Boolean(process.env.E2B_API_KEY?.trim());

  return {
    total_jobs: jobsList.length,
    active_jobs: jobsList.filter((j) => j.is_active).length,
    total_applicants: totalApps,
    passed_cv_gate: passedGate,
    completed_assessments: completed,
    shortlisted_count: shortlisted,
    avg_match_score: avgMatch,
    avg_technical_score: avgTech,
    avg_final_score: avgFinal,
    avg_ai_latency_ms: avgLatency,
    total_ai_tokens: totalTokens,
    total_estimated_cost_usd: totalCost,
    clean_sessions_count: cleanSessionsCount,
    flagged_sessions_count: flaggedSessionsCount,
    job_breakdown: jobBreakdown,
    score_distribution: buckets,
    recent_traces: traces,
    langfuse_enabled: langfuseEnabled,
    e2b_enabled: e2bEnabled,
    observability_note: langfuseEnabled
      ? "Langfuse cloud sync active"
      : ctx.mode === "local"
      ? "In-memory evaluation trace logging active"
      : "PostgreSQL ai_traces logging active",
  };
}

export async function handleBillingStatus(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<BillingStatus> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;

  let activeJobsCount = 0;
  if (ctx.mode === "local") {
    activeJobsCount = Array.from(ctx.store.jobs.values()).filter(
      (j) => j.employer_id === employer.id && j.is_active
    ).length;
  } else {
    const { data: activeRows } = await ctx.supabase
      .from("jobs")
      .select("id")
      .eq("employer_id", employer.id)
      .eq("is_active", true);
    activeJobsCount = (activeRows ?? []).length;
  }

  const isPro = employer.plan_tier === "pro_monthly";
  return {
    company_name: employer.company_name,
    plan_tier: employer.plan_tier,
    active_jobs_count: activeJobsCount,
    max_active_jobs: isPro ? null : 1,
    screenings_used: employer.screenings_used,
    max_screenings: isPro ? null : employer.max_screenings,
    stripe_payment_link: process.env.STRIPE_PAYMENT_LINK?.trim() || null,
    global_price_usd: 49,
    local_price_bdt: 4999,
  };
}

export async function handleBillingUpgradeRequest(
  authHeader: string | null,
  body: {
    payment_method?: string;
    contact_phone?: string;
    transaction_reference?: string | null;
    notes?: string | null;
  },
  cookieHeader?: string | null
): Promise<UpgradeRequestResult> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  requireRole(employer, "owner");

  const phone = (body.contact_phone ?? "").trim();
  if (phone.length < 6) {
    throw new HttpError(400, "Provide a valid contact phone number.");
  }

  if (ctx.mode === "local") {
    const reqItem: UpgradeRequestResult = {
      id: crypto.randomUUID(),
      payment_method: body.payment_method || "bkash",
      status: "pending",
      message:
        "Upgrade request received. Our onboarding team will verify and unlock Veltrix Pro unlimited quotas shortly.",
      created_at: new Date().toISOString(),
    };
    ctx.store.billingRequests.unshift(reqItem);
    await recordAuditEvent(ctx, {
      action: "billing.upgrade_requested",
      entity_type: "billing",
      entity_id: reqItem.id,
      summary: `Submitted Pro upgrade request via ${reqItem.payment_method}.`,
    });
    return reqItem;
  }

  const { data: row, error } = await ctx.supabase
    .from("billing_requests")
    .insert({
      employer_id: employer.id,
      payment_method: body.payment_method || "bkash",
      contact_phone: phone,
      transaction_reference: body.transaction_reference?.trim() || null,
      notes: body.notes?.trim() || null,
      status: "pending",
    })
    .select("*")
    .single();

  if (error || !row) {
    throw new HttpError(500, "Could not submit upgrade request.");
  }

  await recordAuditEvent(ctx, {
    action: "billing.upgrade_requested",
    entity_type: "billing",
    entity_id: String(row.id),
    summary: `Submitted Pro upgrade request via ${String(row.payment_method)}.`,
  });

  return {
    id: String(row.id),
    payment_method: String(row.payment_method),
    status: String(row.status),
    message:
      "Upgrade request received. Our onboarding team will verify and unlock Veltrix Pro unlimited quotas shortly.",
    created_at: String(row.created_at),
  };
}

export async function handleGetTeamSettings(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<WorkspaceSettings> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  return {
    id: employer.id,
    company_name: employer.company_name,
    email: employer.email,
    role: employer.role,
    plan_tier: employer.plan_tier,
    calendly_url: employer.calendly_url,
  };
}

export async function handleUpdateTeamSettings(
  authHeader: string | null,
  body: { company_name?: string; calendly_url?: string | null },
  cookieHeader?: string | null
): Promise<WorkspaceSettings> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  requireRole(employer, "owner");

  const safeCalendly =
    body.calendly_url !== undefined
      ? validateOptionalUrl(body.calendly_url, "Default scheduling link")
      : undefined;

  if (ctx.mode === "local") {
    const emp = ctx.store.employers.get(employer.id);
    if (emp) {
      if (body.company_name !== undefined && body.company_name.trim()) {
        emp.company_name = body.company_name.trim();
      }
      if (safeCalendly !== undefined) {
        emp.calendly_url = safeCalendly;
      }
      await recordAuditEvent(ctx, {
        action: "workspace.settings_updated",
        entity_type: "workspace",
        entity_id: employer.id,
        summary: `Updated workspace profile for ${emp.company_name}.`,
      });
      return {
        id: emp.id,
        company_name: emp.company_name,
        email: emp.email,
        role: employer.role,
        plan_tier: emp.plan_tier,
        calendly_url: emp.calendly_url,
      };
    }
  }

  const updates: Record<string, unknown> = {};
  if (body.company_name !== undefined && body.company_name.trim()) {
    updates.company_name = body.company_name.trim();
  }
  if (safeCalendly !== undefined) {
    updates.calendly_url = safeCalendly;
  }

  let nextCompany = employer.company_name;
  let nextCalendly = employer.calendly_url;

  if (ctx.mode === "supabase" && Object.keys(updates).length > 0) {
    const { data } = await ctx.supabase
      .from("employers")
      .update(updates)
      .eq("id", employer.id)
      .select("company_name, calendly_url")
      .single();
    if (data) {
      nextCompany = String(data.company_name || nextCompany);
      nextCalendly = (data.calendly_url as string | null) ?? null;
    }
  }

  await recordAuditEvent(ctx, {
    action: "workspace.settings_updated",
    entity_type: "workspace",
    entity_id: employer.id,
    summary: `Updated workspace profile for ${nextCompany}.`,
  });

  return {
    id: employer.id,
    company_name: nextCompany,
    email: employer.email,
    role: employer.role,
    plan_tier: employer.plan_tier,
    calendly_url: nextCalendly,
  };
}

export async function handleListTeamMembers(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<TeamMember[]> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;

  if (ctx.mode === "local") {
    return ctx.store.teamMembers.get(employer.id) ?? [];
  }

  const { data: rows } = await ctx.supabase
    .from("employer_members")
    .select("id, employer_id, email, role, status, created_at")
    .eq("employer_id", employer.id)
    .order("created_at", { ascending: true });

  return (rows ?? []).map((r) => ({
    id: String(r.id),
    employer_id: String(r.employer_id),
    email: String(r.email),
    role: r.role as "owner" | "recruiter" | "reviewer",
    status: String(r.status),
    created_at: String(r.created_at),
  }));
}

export async function handleInviteTeamMember(
  authHeader: string | null,
  body: { email?: string; role?: "recruiter" | "reviewer" },
  cookieHeader?: string | null
): Promise<TeamMember> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  requireRole(employer, "owner");

  const email = (body.email ?? "").trim().toLowerCase();
  if (!email.includes("@")) {
    throw new HttpError(400, "Provide a valid teammate email address.");
  }
  if (email === employer.email.toLowerCase()) {
    throw new HttpError(400, "You are already the owner of this workspace.");
  }
  const role: "recruiter" | "reviewer" =
    body.role === "recruiter" ? "recruiter" : "reviewer";

  if (ctx.mode === "local") {
    const list = ctx.store.teamMembers.get(employer.id) ?? [];
    if (list.some((m) => m.email.toLowerCase() === email)) {
      throw new HttpError(
        409,
        "This teammate is already invited to your workspace."
      );
    }
    const created: TeamMember = {
      id: crypto.randomUUID(),
      employer_id: employer.id,
      email,
      role,
      status: "invited",
      created_at: new Date().toISOString(),
    };
    ctx.store.teamMembers.set(employer.id, [...list, created]);
    await recordAuditEvent(ctx, {
      action: "team.member_invited",
      entity_type: "team_member",
      entity_id: created.id,
      summary: `Invited ${email} as ${role}.`,
    });
    return created;
  }

  const { data: existing } = await ctx.supabase
    .from("employer_members")
    .select("id")
    .eq("employer_id", employer.id)
    .eq("email", email)
    .maybeSingle();
  if (existing) {
    throw new HttpError(
      409,
      "This teammate is already invited to your workspace."
    );
  }

  const { data: row, error } = await ctx.supabase
    .from("employer_members")
    .insert({
      employer_id: employer.id,
      email,
      role,
      status: "invited",
    })
    .select("*")
    .single();

  if (error || !row) {
    throw new HttpError(500, "Could not invite teammate.");
  }

  await recordAuditEvent(ctx, {
    action: "team.member_invited",
    entity_type: "team_member",
    entity_id: String(row.id),
    summary: `Invited ${email} as ${role}.`,
  });

  return {
    id: String(row.id),
    employer_id: String(row.employer_id),
    email: String(row.email),
    role: row.role as "owner" | "recruiter" | "reviewer",
    status: String(row.status),
    created_at: String(row.created_at),
  };
}

export async function handleUpdateTeamMemberRole(
  authHeader: string | null,
  memberId: string,
  body: { role?: string },
  cookieHeader?: string | null
): Promise<TeamMember> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  requireRole(employer, "owner");

  if (body.role !== "recruiter" && body.role !== "reviewer") {
    throw new HttpError(400, "Role must be recruiter or reviewer.");
  }
  const nextRole: "recruiter" | "reviewer" = body.role;

  if (ctx.mode === "local") {
    const list = ctx.store.teamMembers.get(employer.id) ?? [];
    const target = list.find((m) => m.id === memberId);
    if (!target) {
      throw new HttpError(404, "Workspace member not found.");
    }
    target.role = nextRole;
    await recordAuditEvent(ctx, {
      action: "team.role_updated",
      entity_type: "team_member",
      entity_id: memberId,
      summary: `Updated ${target.email} role to ${nextRole}.`,
    });
    return target;
  }

  const { data: row } = await ctx.supabase
    .from("employer_members")
    .select("*")
    .eq("id", memberId)
    .maybeSingle();
  if (!row || String(row.employer_id) !== employer.id) {
    throw new HttpError(404, "Workspace member not found.");
  }

  const { data: updated, error } = await ctx.supabase
    .from("employer_members")
    .update({ role: nextRole })
    .eq("id", memberId)
    .select("*")
    .single();
  if (error || !updated) {
    throw new HttpError(500, "Could not update teammate role.");
  }

  await recordAuditEvent(ctx, {
    action: "team.role_updated",
    entity_type: "team_member",
    entity_id: memberId,
    summary: `Updated ${String(updated.email)} role to ${nextRole}.`,
  });

  return {
    id: String(updated.id),
    employer_id: String(updated.employer_id),
    email: String(updated.email),
    role: updated.role as "owner" | "recruiter" | "reviewer",
    status: String(updated.status),
    created_at: String(updated.created_at),
  };
}

export async function handleRemoveTeamMember(
  authHeader: string | null,
  memberId: string,
  cookieHeader?: string | null
): Promise<void> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  requireRole(employer, "owner");

  if (ctx.mode === "local") {
    const list = ctx.store.teamMembers.get(employer.id) ?? [];
    const idx = list.findIndex((m) => m.id === memberId);
    if (idx === -1) {
      throw new HttpError(404, "Workspace member not found.");
    }
    const removed = list[idx];
    const next = [...list.slice(0, idx), ...list.slice(idx + 1)];
    ctx.store.teamMembers.set(employer.id, next);
    await recordAuditEvent(ctx, {
      action: "team.member_removed",
      entity_type: "team_member",
      entity_id: memberId,
      summary: `Removed ${removed.email} from workspace access.`,
    });
    return;
  }

  const { data: row } = await ctx.supabase
    .from("employer_members")
    .select("id, employer_id, email")
    .eq("id", memberId)
    .maybeSingle();

  if (!row || String(row.employer_id) !== employer.id) {
    throw new HttpError(404, "Workspace member not found.");
  }

  await ctx.supabase.from("employer_members").delete().eq("id", memberId);
  await recordAuditEvent(ctx, {
    action: "team.member_removed",
    entity_type: "team_member",
    entity_id: memberId,
    summary: `Removed ${String(row.email)} from workspace access.`,
  });
}

export async function handleListCandidates(
  authHeader: string | null,
  filters: {
    q?: string | null;
    job_id?: string | null;
    stage?: string | null;
    min_score?: number | null;
    integrity?: string | null;
  },
  cookieHeader?: string | null
): Promise<TalentPoolCandidate[]> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;

  let pool: TalentPoolCandidate[] = [];

  if (ctx.mode === "local") {
    const jobsMap = new Map(
      Array.from(ctx.store.jobs.values())
        .filter((j) => j.employer_id === employer.id)
        .map((j) => [j.id, j])
    );
    pool = Array.from(ctx.store.applications.values())
      .filter((a) => jobsMap.has(a.job_id))
      .map((a) => {
        const job = jobsMap.get(a.job_id)!;
        const assess = ctx.store.assessments.get(a.id);
        return {
          ...toLeaderboardCandidate(a, assess),
          job_id: job.id,
          job_title: job.title,
          department: job.department,
        };
      });
  } else {
    const { data: jobRows } = await ctx.supabase
      .from("jobs")
      .select("id, title, department")
      .eq("employer_id", employer.id);
    if (!jobRows || jobRows.length === 0) return [];

    const jobMeta = new Map(
      jobRows.map((j) => [
        String(j.id),
        { title: String(j.title), department: String(j.department ?? "Engineering") },
      ])
    );
    const jobIds = Array.from(jobMeta.keys());
    const { data: appRows } = await ctx.supabase
      .from("applications")
      .select("*")
      .in("job_id", jobIds)
      .order("final_score", { ascending: false });

    const appIds = (appRows ?? []).map((a) => String(a.id));
    const assessMap = new Map<string, Record<string, unknown>>();
    if (appIds.length > 0) {
      const { data: assessRows } = await supabaseOrNullRows(
        ctx.supabase,
        appIds
      );
      for (const r of assessRows) {
        assessMap.set(String(r.application_id), r);
      }
    }

    pool = (appRows ?? []).map((app) => {
      const a = app as Record<string, unknown>;
      const assess = assessMap.get(String(a.id));
      const meta = jobMeta.get(String(a.job_id)) ?? {
        title: "Open Role",
        department: "Engineering",
      };
      return {
        id: String(a.id),
        job_id: String(a.job_id),
        job_title: meta.title,
        department: meta.department,
        candidate_name: String(a.candidate_name),
        candidate_email: String(a.candidate_email),
        linkedin_github_url: (a.linkedin_github_url as string | null) ?? null,
        years_of_experience: Number(a.years_of_experience ?? 0),
        strongest_project: (a.strongest_project as string | null) ?? null,
        education: (a.education as string | null) ?? null,
        extracted_skills: Array.isArray(a.extracted_skills)
          ? (a.extracted_skills as string[])
          : [],
        semantic_similarity: Number(a.semantic_similarity ?? 0),
        rubric_score: Number(a.rubric_score ?? 0),
        match_score: Number(a.match_score ?? 0),
        technical_score: Number(a.technical_score ?? 0),
        final_score: Number(a.final_score ?? 0),
        matched_strengths: Array.isArray(a.matched_strengths)
          ? (a.matched_strengths as string[])
          : [],
        missing_gaps: Array.isArray(a.missing_gaps)
          ? (a.missing_gaps as string[])
          : [],
        ai_reasoning_summary: (a.ai_reasoning_summary as string | null) ?? null,
        ai_latency_ms: Number(a.ai_latency_ms ?? 0),
        stage: a.stage as ApplicationStage,
        has_resume_pdf: Boolean(a.resume_storage_path),
        assessment_status: assess ? String(assess.status) : null,
        tab_switches: assess ? Number(assess.tab_switches ?? 0) : 0,
        paste_burst_count: assess ? Number(assess.paste_burst_count ?? 0) : 0,
        overtime_flagged: assess ? Boolean(assess.overtime_flagged) : false,
        time_taken_seconds: assess
          ? (assess.time_taken_seconds as number | null) ?? null
          : null,
        grading_feedback: assess
          ? (assess.grading_feedback as string | null) ?? null
          : null,
        question_evaluations:
          assess && Array.isArray(assess.question_evaluations)
            ? (assess.question_evaluations as QuestionEvaluation[])
            : [],
        created_at: String(a.created_at),
      };
    });
  }

  const qLower = (filters.q ?? "").trim().toLowerCase();
  const minScore =
    filters.min_score !== undefined && filters.min_score !== null
      ? Number(filters.min_score)
      : null;

  return pool
    .filter((c) => {
      if (filters.job_id && filters.job_id !== "all" && c.job_id !== filters.job_id) {
        return false;
      }
      if (filters.stage && filters.stage !== "All" && c.stage !== filters.stage) {
        return false;
      }
      if (minScore !== null && Number.isFinite(minScore) && c.final_score < minScore) {
        return false;
      }
      const hasFlag =
        c.tab_switches > 0 || c.paste_burst_count > 0 || c.overtime_flagged;
      if (filters.integrity === "clean" && hasFlag) return false;
      if (filters.integrity === "flagged" && !hasFlag) return false;
      if (qLower) {
        const hay = [
          c.candidate_name,
          c.candidate_email,
          c.job_title,
          c.extracted_skills.join(" "),
          c.strongest_project ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    })
    .sort((a, b) => b.final_score - a.final_score);
}

async function supabaseOrNullRows(
  supabase: SupabaseClient,
  appIds: string[]
): Promise<{ data: Array<Record<string, unknown>> }> {
  const { data } = await supabase
    .from("assessments")
    .select("*")
    .in("application_id", appIds);
  return { data: (data ?? []) as Array<Record<string, unknown>> };
}

export async function handleBulkUpdateStage(
  authHeader: string | null,
  body: { application_ids?: string[]; stage?: string },
  cookieHeader?: string | null
): Promise<{ updated_count: number; stage: ApplicationStage }> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  requireRole(ctx.employer, "owner", "recruiter");
  const validStage = assertValidStage(String(body.stage ?? ""));
  const ids = Array.from(
    new Set((body.application_ids ?? []).map((id) => String(id).trim()).filter(Boolean))
  );
  if (ids.length === 0) {
    throw new HttpError(400, "Select at least one candidate to update.");
  }
  if (ids.length > 100) {
    throw new HttpError(400, "Bulk stage updates are limited to 100 candidates at a time.");
  }

  if (ctx.mode === "local") {
    let updatedCount = 0;
    for (const id of ids) {
      const app = ctx.store.applications.get(id);
      if (!app) {
        throw new HttpError(404, `Application ${id} not found.`);
      }
      requireMemoryJobOwner(ctx.store, app.job_id, ctx.employer.id);
    }
    for (const id of ids) {
      const app = ctx.store.applications.get(id);
      if (app) {
        app.stage = validStage;
        updatedCount += 1;
      }
    }
    await recordAuditEvent(ctx, {
      action: "candidate.bulk_stage_changed",
      entity_type: "application",
      entity_id: ids[0] ?? null,
      summary: `Bulk moved ${updatedCount} candidate(s) to ${validStage}.`,
    });
    return { updated_count: updatedCount, stage: validStage };
  }

  const { data: apps } = await ctx.supabase
    .from("applications")
    .select("id, job_id")
    .in("id", ids);
  if (!apps || apps.length !== ids.length) {
    throw new HttpError(404, "One or more selected applications were not found.");
  }
  const uniqueJobIds = Array.from(new Set(apps.map((a) => String(a.job_id))));
  for (const jobId of uniqueJobIds) {
    await requireSupabaseJobOwner(ctx.supabase, jobId, ctx.employer.id);
  }

  await ctx.supabase
    .from("applications")
    .update({ stage: validStage })
    .in("id", ids);

  await recordAuditEvent(ctx, {
    action: "candidate.bulk_stage_changed",
    entity_type: "application",
    entity_id: ids[0] ?? null,
    summary: `Bulk moved ${ids.length} candidate(s) to ${validStage}.`,
  });

  return { updated_count: ids.length, stage: validStage };
}

export async function handleListAuditLogs(
  authHeader: string | null,
  actionFilter: string | null,
  cookieHeader?: string | null
): Promise<AuditLogItem[]> {
  const ctx = await resolveEmployerContext(authHeader, cookieHeader);
  const { employer } = ctx;
  const filterVal = (actionFilter ?? "").trim().toLowerCase();

  let items: AuditLogItem[] = [];
  if (ctx.mode === "local") {
    items = ctx.store.auditLogs
      .filter((entry) => entry.employer_id === employer.id)
      .slice(0, 150);
  } else {
    try {
      const { data } = await ctx.supabase
        .from("audit_logs")
        .select("*")
        .eq("employer_id", employer.id)
        .order("created_at", { ascending: false })
        .limit(150);
      items = (data ?? []).map((r) => ({
        id: String(r.id),
        employer_id: String(r.employer_id),
        actor_email: String(r.actor_email),
        actor_role: String(r.actor_role),
        action: String(r.action),
        entity_type: String(r.entity_type),
        entity_id: (r.entity_id as string | null) ?? null,
        summary: String(r.summary),
        created_at: String(r.created_at),
      }));
    } catch {
      items = [];
    }
  }

  if (!filterVal || filterVal === "all") return items;
  return items.filter(
    (item) =>
      item.action.toLowerCase().includes(filterVal) ||
      item.entity_type.toLowerCase() === filterVal
  );
}

export async function handleExportAuditCsv(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<string> {
  const items = await handleListAuditLogs(authHeader, null, cookieHeader);
  const header = [
    "Timestamp",
    "Actor Email",
    "Role",
    "Action",
    "Entity Type",
    "Entity ID",
    "Summary",
  ]
    .map(escapeCsvCell)
    .join(",");

  const rows = items.map((item) =>
    [
      item.created_at,
      item.actor_email,
      item.actor_role,
      item.action,
      item.entity_type,
      item.entity_id ?? "",
      item.summary,
    ]
      .map(escapeCsvCell)
      .join(",")
  );
  return [header, ...rows].join("\n");
}

export function mapErrorToResponse(err: unknown): {
  status: number;
  detail: string;
} {
  if (err instanceof HttpError || err instanceof AuthHttpError) {
    return { status: err.status, detail: err.message };
  }
  if (err instanceof Error) {
    return { status: 500, detail: err.message };
  }
  return { status: 500, detail: "Internal server error." };
}

// Keep unused import reference check satisfied
export { toLeaderboardCandidate };
