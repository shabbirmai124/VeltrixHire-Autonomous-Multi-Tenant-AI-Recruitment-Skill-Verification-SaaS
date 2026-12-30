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
  authenticateEmployerLocal,
  extractLocalSessionToken,
  markEmployerDeleted,
  revokeLocalSessionToken,
} from "@/lib/server/local-auth";
import {
  extractResumeDocument,
  ResumeValidationError,
} from "@/lib/server/pdf";
import {
  executeCandidateCode,
  SandboxValidationError,
} from "@/lib/server/sandbox";
import {
  getMemoryStore,
  type StoredEmployer,
  toLeaderboardCandidate,
} from "@/lib/server/store";
import {
  authenticateEmployerFromSupabase,
  AuthHttpError,
  getSupabaseAdminClient,
  getSupabaseServerConfig,
  type AuthenticatedEmployer,
} from "@/lib/server/supabase-backend";
import {
  computeFinalScore,
  computeHybridMatchScore,
  cosineSimilarity,
  parsePgvector,
} from "@/lib/server/vector";
import type {
  AITraceItem,
  AnalyticsJobBreakdown,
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
import { escapeCsvCell, sanitizeExternalUrl, stripeCheckoutUrl } from "@/lib/url";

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
const VALID_MEMBER_ROLES = new Set<"recruiter" | "reviewer">([
  "recruiter",
  "reviewer",
]);

function normalizeSkills(skills: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of skills) {
    const s = String(raw).trim();
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s.slice(0, 80));
    }
  }
  return out.slice(0, 30);
}

function clampPassThreshold(val: unknown, fallback = 70): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(90, Math.max(50, Math.round(num)));
}

function clampAssessmentMinutes(val: unknown, fallback = 12): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(30, Math.max(5, Math.round(num)));
}

function validateOptionalExternalUrl(
  raw: string | null | undefined,
  fieldLabel: string
): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const safe = sanitizeExternalUrl(trimmed);
  if (!safe) {
    throw new HttpError(
      400,
      `${fieldLabel} must be a valid http(s) URL without active scripts.`
    );
  }
  return safe;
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

async function authenticateEmployer(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<{ supabase: SupabaseClient | null; employer: AuthenticatedEmployer }> {
  const supabase = getSupabaseAdminClient();
  if (supabase) {
    const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
    return { supabase, employer };
  }
  const localEmployer = authenticateEmployerLocal(authHeader, cookieHeader);
  if (!localEmployer) {
    throw new HttpError(
      401,
      "Authentication required. Sign in to access your employer workspace."
    );
  }
  return { supabase: null, employer: localEmployer };
}

function getOrCreateMemoryEmployer(employer: AuthenticatedEmployer): StoredEmployer {
  const store = getMemoryStore();
  let emp = store.employers.get(employer.id);
  if (!emp) {
    emp = {
      id: employer.id,
      company_name: employer.company_name,
      email: employer.email,
      plan_tier:
        employer.plan_tier === "pro_monthly" ? "pro_monthly" : "free_pilot",
      max_screenings: employer.max_screenings,
      screenings_used: employer.screenings_used,
      calendly_url: employer.calendly_url,
    };
    store.employers.set(employer.id, emp);
  }
  return emp;
}

function recordMemoryTrace(params: {
  employer_id: string;
  operation: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
}) {
  const store = getMemoryStore();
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

function recordMemoryAudit(params: {
  employer: AuthenticatedEmployer;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  summary: string;
}) {
  const store = getMemoryStore();
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    employer_id: params.employer.id,
    actor_email: params.employer.actor_email,
    actor_role: params.employer.role,
    action: params.action,
    entity_type: params.entity_type,
    entity_id: params.entity_id ?? null,
    summary: params.summary,
    created_at: new Date().toISOString(),
  });
  if (store.auditLogs.length > 500) {
    store.auditLogs.length = 500;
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

async function recordSupabaseAudit(
  supabase: SupabaseClient,
  params: {
    employer: AuthenticatedEmployer;
    action: string;
    entity_type: string;
    entity_id?: string | null;
    summary: string;
  }
): Promise<void> {
  try {
    await supabase.from("audit_logs").insert({
      employer_id: params.employer.id,
      actor_email: params.employer.actor_email,
      actor_role: params.employer.role,
      action: params.action,
      entity_type: params.entity_type,
      entity_id: params.entity_id ?? null,
      summary: params.summary,
    });
  } catch {
    // non-fatal audit logging
  }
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

function isFlaggedCandidate(c: {
  tab_switches: number;
  paste_burst_count: number;
  overtime_flagged: boolean;
}): boolean {
  return c.tab_switches > 0 || c.paste_burst_count > 0 || c.overtime_flagged;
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
      .select(
        "id, company_name, title, department, experience_level, location, salary_range, employment_type, description, required_skills, pass_threshold, assessment_minutes, is_active, created_at"
      )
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
      pass_threshold: clampPassThreshold(
        r.pass_threshold as number | undefined,
        70
      ),
      assessment_minutes: clampAssessmentMinutes(
        r.assessment_minutes as number | undefined,
        12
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
        pass_threshold: j.pass_threshold ?? 70,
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
      .select(
        "id, company_name, title, department, experience_level, location, salary_range, employment_type, description, required_skills, pass_threshold, assessment_minutes, is_active, created_at"
      )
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
      pass_threshold: clampPassThreshold(
        row.pass_threshold as number | undefined,
        70
      ),
      assessment_minutes: clampAssessmentMinutes(
        row.assessment_minutes as number | undefined,
        12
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
    pass_threshold: job.pass_threshold ?? 70,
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
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner", "recruiter");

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

  if (supabase) {
    await recordSupabaseTrace(supabase, {
      employer_id: employer.id,
      operation: "job_polish",
      model: usage.model,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      latency_ms: usage.latency_ms,
    });
  } else {
    recordMemoryTrace({
      employer_id: employer.id,
      operation: "job_polish",
      ...usage,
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
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  if (supabase) {
    const { data: jobRows } = await supabase
      .from("jobs")
      .select(
        "id, employer_id, company_name, title, department, experience_level, location, salary_range, employment_type, calendly_url, description, required_skills, pass_threshold, assessment_minutes, is_active, created_at"
      )
      .eq("employer_id", employer.id)
      .order("created_at", { ascending: false });

    if (!jobRows || jobRows.length === 0) return [];

    const jobIds = jobRows.map((j) => String(j.id));
    const thresholdByJob = new Map<string, number>();
    for (const j of jobRows) {
      thresholdByJob.set(
        String(j.id),
        clampPassThreshold(
          j.pass_threshold as number | undefined,
          PASS_GATE_THRESHOLD
        )
      );
    }

    const { data: appRows } = await supabase
      .from("applications")
      .select("job_id, match_score")
      .in("job_id", jobIds);

    const totalCounts = new Map<string, number>();
    const qualifiedCounts = new Map<string, number>();
    for (const app of appRows ?? []) {
      const jid = String(app.job_id);
      const thresh = thresholdByJob.get(jid) ?? PASS_GATE_THRESHOLD;
      totalCounts.set(jid, (totalCounts.get(jid) ?? 0) + 1);
      if (Number(app.match_score ?? 0) >= thresh) {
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
      calendly_url: sanitizeExternalUrl(
        (row.calendly_url as string | null) ?? null
      ),
      description: String(row.description),
      required_skills: Array.isArray(row.required_skills)
        ? (row.required_skills as string[])
        : [],
      pass_threshold: clampPassThreshold(
        row.pass_threshold as number | undefined,
        70
      ),
      assessment_minutes: clampAssessmentMinutes(
        row.assessment_minutes as number | undefined,
        12
      ),
      is_active: Boolean(row.is_active),
      applicant_count: totalCounts.get(String(row.id)) ?? 0,
      qualified_count: qualifiedCounts.get(String(row.id)) ?? 0,
      created_at: String(row.created_at),
    }));
  }

  const store = getMemoryStore();
  const employerJobs = Array.from(store.jobs.values())
    .filter((j) => j.employer_id === employer.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const apps = Array.from(store.applications.values());
  return employerJobs.map((job) => {
    const jobApps = apps.filter((a) => a.job_id === job.id);
    const thresh = job.pass_threshold ?? PASS_GATE_THRESHOLD;
    return {
      ...job,
      pass_threshold: thresh,
      assessment_minutes: job.assessment_minutes ?? 12,
      applicant_count: jobApps.length,
      qualified_count: jobApps.filter((a) => a.match_score >= thresh).length,
    };
  });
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
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner", "recruiter");

  const safeCalendly = validateOptionalExternalUrl(
    body.calendly_url,
    "Auto-booking calendar URL"
  );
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

  const passThreshold = clampPassThreshold(body.pass_threshold, 70);
  const assessmentMinutes = clampAssessmentMinutes(body.assessment_minutes, 12);
  const expLevel = (body.experience_level ?? "Mid-Senior").trim() || "Mid-Senior";
  const department = (body.department ?? "Engineering").trim() || "Engineering";
  const location = (body.location ?? "Remote").trim() || "Remote";
  const employmentType =
    (body.employment_type ?? "Full-time").trim() || "Full-time";
  const salaryRange = body.salary_range?.trim() || null;

  if (supabase) {
    if (employer.plan_tier === "free_pilot") {
      const { data: activeJobs } = await supabase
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
    }

    const embedInput = `${title} (${expLevel})\nSkills: ${skills.join(
      ", "
    )}\n${description}`;
    const { vector: jobEmbedding, usage } = await generateEmbedding(
      embedInput,
      "RETRIEVAL_DOCUMENT"
    );

    const { data: row, error } = await supabase
      .from("jobs")
      .insert({
        employer_id: employer.id,
        company_name: employer.company_name,
        title,
        department,
        experience_level: expLevel,
        location,
        salary_range: salaryRange,
        employment_type: employmentType,
        calendly_url: safeCalendly,
        description,
        required_skills: skills,
        pass_threshold: passThreshold,
        assessment_minutes: assessmentMinutes,
        job_embedding: jobEmbedding,
        is_active: true,
      })
      .select("*")
      .single();

    if (error || !row) {
      throw new HttpError(500, "Failed to create job.");
    }

    await recordSupabaseTrace(supabase, {
      employer_id: employer.id,
      job_id: String(row.id),
      operation: "job_embedding",
      model: usage.model,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      latency_ms: usage.latency_ms,
    });
    await recordSupabaseAudit(supabase, {
      employer,
      action: "job.created",
      entity_type: "job",
      entity_id: String(row.id),
      summary: `Published role pipeline "${title}" (gate ${passThreshold}/100, ${assessmentMinutes}m window)`,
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
      pass_threshold: passThreshold,
      assessment_minutes: assessmentMinutes,
      is_active: Boolean(row.is_active),
      applicant_count: 0,
      qualified_count: 0,
      created_at: String(row.created_at),
    };
  }

  // In-memory mode
  const store = getMemoryStore();
  getOrCreateMemoryEmployer(employer);

  if (employer.plan_tier === "free_pilot") {
    const activeCount = Array.from(store.jobs.values()).filter(
      (j) => j.employer_id === employer.id && j.is_active
    ).length;
    if (activeCount >= 1) {
      throw new HttpError(
        402,
        "Free Pilot allows 1 active job post at a time. Upgrade to Veltrix Pro or pause an existing job to publish another."
      );
    }
  }

  const embedInput = `${title} (${expLevel})\nSkills: ${skills.join(
    ", "
  )}\n${description}`;
  const { vector: jobEmbedding, usage } = await generateEmbedding(
    embedInput,
    "RETRIEVAL_DOCUMENT"
  );

  const jobId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const stored = {
    id: jobId,
    employer_id: employer.id,
    company_name: employer.company_name,
    title,
    department,
    experience_level: expLevel,
    location,
    salary_range: salaryRange,
    employment_type: employmentType,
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
  store.jobs.set(jobId, stored);

  recordMemoryTrace({
    employer_id: employer.id,
    operation: "job_embedding",
    ...usage,
  });
  recordMemoryAudit({
    employer,
    action: "job.created",
    entity_type: "job",
    entity_id: jobId,
    summary: `Published role pipeline "${title}" (gate ${passThreshold}/100, ${assessmentMinutes}m window)`,
  });

  return {
    id: stored.id,
    employer_id: stored.employer_id,
    company_name: stored.company_name,
    title: stored.title,
    department: stored.department,
    experience_level: stored.experience_level,
    location: stored.location,
    salary_range: stored.salary_range,
    employment_type: stored.employment_type,
    calendly_url: stored.calendly_url,
    description: stored.description,
    required_skills: stored.required_skills,
    pass_threshold: stored.pass_threshold,
    assessment_minutes: stored.assessment_minutes,
    is_active: stored.is_active,
    applicant_count: 0,
    qualified_count: 0,
    created_at: stored.created_at,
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
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner", "recruiter");

  const safeCalendly =
    body.calendly_url !== undefined
      ? validateOptionalExternalUrl(body.calendly_url, "Auto-booking calendar URL")
      : undefined;

  if (supabase) {
    const existing = await requireSupabaseJobOwner(supabase, jobId, employer.id);

    if (
      body.is_active === true &&
      !existing.is_active &&
      employer.plan_tier === "free_pilot"
    ) {
      const { data: activeJobs } = await supabase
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
    if (body.title !== undefined) {
      const t = body.title.trim();
      if (t.length < 2) throw new HttpError(400, "Job title is too short.");
      updates.title = t;
    }
    if (body.department !== undefined)
      updates.department = body.department.trim() || "Engineering";
    if (body.experience_level !== undefined)
      updates.experience_level = body.experience_level.trim() || "Mid-Senior";
    if (body.location !== undefined)
      updates.location = body.location.trim() || "Remote";
    if (body.employment_type !== undefined)
      updates.employment_type = body.employment_type.trim() || "Full-time";
    if (body.salary_range !== undefined)
      updates.salary_range = body.salary_range?.trim() || null;
    if (safeCalendly !== undefined) updates.calendly_url = safeCalendly;
    if (body.description !== undefined) {
      const d = body.description.trim();
      if (d.length < 30) {
        throw new HttpError(
          400,
          "Job description must be at least 30 characters."
        );
      }
      updates.description = d;
    }
    if (body.required_skills !== undefined) {
      const sk = normalizeSkills(body.required_skills);
      if (sk.length === 0) {
        throw new HttpError(400, "Provide at least one required skill.");
      }
      updates.required_skills = sk;
    }
    if (body.pass_threshold !== undefined) {
      updates.pass_threshold = clampPassThreshold(body.pass_threshold, 70);
    }
    if (body.assessment_minutes !== undefined) {
      updates.assessment_minutes = clampAssessmentMinutes(
        body.assessment_minutes,
        12
      );
    }

    if (
      updates.title !== undefined ||
      updates.description !== undefined ||
      updates.required_skills !== undefined
    ) {
      const nextTitle = String(updates.title ?? existing.title);
      const nextLevel = String(
        updates.experience_level ?? existing.experience_level
      );
      const nextSkills = (updates.required_skills ??
        existing.required_skills ??
        []) as string[];
      const nextDesc = String(updates.description ?? existing.description);
      const embedRes = await generateEmbedding(
        `${nextTitle} (${nextLevel})\nSkills: ${nextSkills.join(", ")}\n${nextDesc}`,
        "RETRIEVAL_DOCUMENT"
      );
      updates.job_embedding = embedRes.vector;
    }

    let updated = existing;
    if (Object.keys(updates).length > 0) {
      const { data } = await supabase
        .from("jobs")
        .update(updates)
        .eq("id", jobId)
        .select("*")
        .single();
      if (data) updated = data as Record<string, unknown>;
    }

    await recordSupabaseAudit(supabase, {
      employer,
      action: "job.updated",
      entity_type: "job",
      entity_id: jobId,
      summary: `Updated role configuration for "${String(updated.title)}"`,
    });

    const resolvedThreshold = clampPassThreshold(
      updated.pass_threshold as number | undefined,
      70
    );
    const { data: jobApps } = await supabase
      .from("applications")
      .select("match_score")
      .eq("job_id", jobId);
    const applicantCount = (jobApps ?? []).length;
    const qualifiedCount = (jobApps ?? []).filter(
      (a) => Number(a.match_score ?? 0) >= resolvedThreshold
    ).length;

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
      pass_threshold: resolvedThreshold,
      assessment_minutes: clampAssessmentMinutes(
        updated.assessment_minutes as number | undefined,
        12
      ),
      is_active: Boolean(updated.is_active),
      applicant_count: applicantCount,
      qualified_count: qualifiedCount,
      created_at: String(updated.created_at),
    };
  }

  // In-memory mode
  const store = getMemoryStore();
  const job = store.jobs.get(jobId);
  if (!job) throw new HttpError(404, "Job not found.");
  if (job.employer_id !== employer.id) {
    throw new HttpError(403, "You do not have permission to access this job.");
  }

  if (
    body.is_active === true &&
    !job.is_active &&
    employer.plan_tier === "free_pilot"
  ) {
    const activeOthers = Array.from(store.jobs.values()).filter(
      (j) => j.employer_id === employer.id && j.is_active && j.id !== jobId
    );
    if (activeOthers.length >= 1) {
      throw new HttpError(
        402,
        "Free Pilot supports 1 active job at a time. Pause another job or upgrade to Veltrix Pro."
      );
    }
  }

  let reembed = false;
  if (body.is_active !== undefined) job.is_active = Boolean(body.is_active);
  if (body.title !== undefined) {
    const t = body.title.trim();
    if (t.length < 2) throw new HttpError(400, "Job title is too short.");
    job.title = t;
    reembed = true;
  }
  if (body.department !== undefined) {
    job.department = body.department.trim() || "Engineering";
  }
  if (body.experience_level !== undefined) {
    job.experience_level = body.experience_level.trim() || "Mid-Senior";
    reembed = true;
  }
  if (body.location !== undefined) {
    job.location = body.location.trim() || "Remote";
  }
  if (body.employment_type !== undefined) {
    job.employment_type = body.employment_type.trim() || "Full-time";
  }
  if (body.salary_range !== undefined) {
    job.salary_range = body.salary_range?.trim() || null;
  }
  if (safeCalendly !== undefined) {
    job.calendly_url = safeCalendly;
  }
  if (body.description !== undefined) {
    const d = body.description.trim();
    if (d.length < 30) {
      throw new HttpError(
        400,
        "Job description must be at least 30 characters."
      );
    }
    job.description = d;
    reembed = true;
  }
  if (body.required_skills !== undefined) {
    const sk = normalizeSkills(body.required_skills);
    if (sk.length === 0) {
      throw new HttpError(400, "Provide at least one required skill.");
    }
    job.required_skills = sk;
    reembed = true;
  }
  if (body.pass_threshold !== undefined) {
    job.pass_threshold = clampPassThreshold(
      body.pass_threshold,
      job.pass_threshold ?? 70
    );
  }
  if (body.assessment_minutes !== undefined) {
    job.assessment_minutes = clampAssessmentMinutes(
      body.assessment_minutes,
      job.assessment_minutes ?? 12
    );
  }

  if (reembed) {
    const embedRes = await generateEmbedding(
      `${job.title} (${job.experience_level})\nSkills: ${job.required_skills.join(
        ", "
      )}\n${job.description}`,
      "RETRIEVAL_DOCUMENT"
    );
    job.job_embedding = embedRes.vector;
    recordMemoryTrace({
      employer_id: employer.id,
      operation: "job_embedding",
      ...embedRes.usage,
    });
  }

  recordMemoryAudit({
    employer,
    action: "job.updated",
    entity_type: "job",
    entity_id: jobId,
    summary: `Updated role configuration for "${job.title}"`,
  });

  const jobApps = Array.from(store.applications.values()).filter(
    (a) => a.job_id === job.id
  );
  const thresh = job.pass_threshold ?? PASS_GATE_THRESHOLD;

  return {
    id: job.id,
    employer_id: job.employer_id,
    company_name: job.company_name,
    title: job.title,
    department: job.department,
    experience_level: job.experience_level,
    location: job.location,
    salary_range: job.salary_range,
    employment_type: job.employment_type,
    calendly_url: job.calendly_url,
    description: job.description,
    required_skills: job.required_skills,
    pass_threshold: thresh,
    assessment_minutes: job.assessment_minutes ?? 12,
    is_active: job.is_active,
    applicant_count: jobApps.length,
    qualified_count: jobApps.filter((a) => a.match_score >= thresh).length,
    created_at: job.created_at,
  };
}

export async function handleDeleteJob(
  authHeader: string | null,
  jobId: string,
  cookieHeader?: string | null
): Promise<void> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner", "recruiter");

  if (supabase) {
    const jobRow = await requireSupabaseJobOwner(supabase, jobId, employer.id);
    const { error } = await supabase.from("jobs").delete().eq("id", jobId);
    if (error) {
      throw new HttpError(500, "Could not delete job pipeline.");
    }
    await recordSupabaseAudit(supabase, {
      employer,
      action: "job.deleted",
      entity_type: "job",
      entity_id: jobId,
      summary: `Deleted role pipeline "${String(jobRow.title ?? jobId)}"`,
    });
    return;
  }

  const store = getMemoryStore();
  const job = store.jobs.get(jobId);
  if (!job) throw new HttpError(404, "Job not found.");
  if (job.employer_id !== employer.id) {
    throw new HttpError(403, "You do not have permission to delete this job.");
  }

  const title = job.title;
  store.jobs.delete(jobId);
  for (const [appId, app] of Array.from(store.applications.entries())) {
    if (app.job_id === jobId) {
      store.applications.delete(appId);
      store.assessments.delete(appId);
      store.notes.delete(appId);
    }
  }

  recordMemoryAudit({
    employer,
    action: "job.deleted",
    entity_type: "job",
    entity_id: jobId,
    summary: `Deleted role pipeline "${title}" and associated candidate records`,
  });
}

export async function handleJobLeaderboard(
  authHeader: string | null,
  jobId: string,
  cookieHeader?: string | null
): Promise<LeaderboardData> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  if (supabase) {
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
        assessMap.set(
          String(row.application_id),
          row as Record<string, unknown>
        );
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
        linkedin_github_url: sanitizeExternalUrl(
          (app.linkedin_github_url as string | null) ?? null
        ),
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

    const jobThreshold = clampPassThreshold(
      job.pass_threshold as number | undefined,
      PASS_GATE_THRESHOLD
    );
    const passedGate = candidates.filter(
      (c) => c.match_score >= jobThreshold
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

  // In-memory mode
  const store = getMemoryStore();
  const job = store.jobs.get(jobId);
  if (!job) throw new HttpError(404, "Job not found.");
  if (job.employer_id !== employer.id) {
    throw new HttpError(403, "You do not have permission to access this job.");
  }

  const candidates = Array.from(store.applications.values())
    .filter((a) => a.job_id === jobId)
    .map((app) => {
      const candidate = toLeaderboardCandidate(
        app,
        store.assessments.get(app.id)
      );
      candidate.linkedin_github_url = sanitizeExternalUrl(
        candidate.linkedin_github_url
      );
      return candidate;
    })
    .sort((a, b) => b.final_score - a.final_score);

  const thresh = job.pass_threshold ?? PASS_GATE_THRESHOLD;
  const passedGate = candidates.filter((c) => c.match_score >= thresh).length;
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
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  const qLower = (filters.q ?? "").trim().toLowerCase();
  const jobFilter = (filters.job_id ?? "").trim();
  const stageFilter = (filters.stage ?? "").trim();
  const minScore = Number(filters.min_score ?? 0);
  const integrity = (filters.integrity ?? "all").trim().toLowerCase();

  let pool: TalentPoolCandidate[] = [];

  if (supabase) {
    const jobs = await handleListEmployerJobs(authHeader, cookieHeader);
    const filteredJobs = jobFilter
      ? jobs.filter((j) => j.id === jobFilter)
      : jobs;
    const boards = await Promise.all(
      filteredJobs.map((j) =>
        handleJobLeaderboard(authHeader, j.id, cookieHeader)
      )
    );
    for (const board of boards) {
      for (const cand of board.candidates) {
        pool.push({
          ...cand,
          job_id: board.job_id,
          job_title: board.job_title,
        });
      }
    }
  } else {
    const store = getMemoryStore();
    const jobMap = new Map(
      Array.from(store.jobs.values())
        .filter((j) => j.employer_id === employer.id)
        .map((j) => [j.id, j])
    );

    for (const app of store.applications.values()) {
      const job = jobMap.get(app.job_id);
      if (!job) continue;
      if (jobFilter && job.id !== jobFilter) continue;
      const cand = toLeaderboardCandidate(app, store.assessments.get(app.id));
      cand.linkedin_github_url = sanitizeExternalUrl(cand.linkedin_github_url);
      pool.push({
        ...cand,
        job_id: job.id,
        job_title: job.title,
      });
    }
  }

  pool = pool.filter((c) => {
    if (stageFilter && c.stage !== stageFilter) return false;
    if (Number.isFinite(minScore) && minScore > 0 && c.final_score < minScore) {
      return false;
    }
    const flagged = isFlaggedCandidate(c);
    if (integrity === "flagged" && !flagged) return false;
    if (integrity === "clean" && flagged) return false;
    if (qLower) {
      const haystack = [
        c.candidate_name,
        c.candidate_email,
        c.job_title,
        c.strongest_project ?? "",
        c.extracted_skills.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(qLower)) return false;
    }
    return true;
  });

  pool.sort((a, b) => b.final_score - a.final_score);
  return pool;
}

export async function handleSemanticSearch(
  authHeader: string | null,
  jobId: string,
  body: { query?: string; limit?: number },
  cookieHeader?: string | null
): Promise<SemanticSearchMatch[]> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  const query = (body.query ?? "").trim();
  if (query.length < 3) {
    throw new HttpError(400, "Query must be at least 3 characters.");
  }
  const limit = Math.min(50, Math.max(1, Number(body.limit ?? 10)));

  if (supabase) {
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

  // In-memory mode
  const store = getMemoryStore();
  const job = store.jobs.get(jobId);
  if (!job) throw new HttpError(404, "Job not found.");
  if (job.employer_id !== employer.id) {
    throw new HttpError(403, "You do not have permission to access this job.");
  }

  const { vector: queryVec, usage } = await generateEmbedding(
    query,
    "RETRIEVAL_QUERY"
  );
  recordMemoryTrace({
    employer_id: employer.id,
    operation: "semantic_search",
    ...usage,
  });

  const matches: SemanticSearchMatch[] = Array.from(
    store.applications.values()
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
  const candidateName = String(formData.get("candidate_name") ?? "").slice(
    0,
    120
  );
  const candidateEmail = String(formData.get("candidate_email") ?? "").slice(
    0,
    254
  );
  const linkedinRaw = String(formData.get("linkedin_github_url") ?? "");
  const safeLinkedin = validateOptionalExternalUrl(
    linkedinRaw,
    "LinkedIn / GitHub URL"
  );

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

    const passThreshold = clampPassThreshold(
      job.pass_threshold as number | undefined,
      PASS_GATE_THRESHOLD
    );
    const assessLimitSeconds =
      clampAssessmentMinutes(
        job.assessment_minutes as number | undefined,
        12
      ) * 60;
    const qualified = hybridMatchScore >= passThreshold;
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
        linkedin_github_url: safeLinkedin,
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
        time_limit_seconds: assessLimitSeconds,
        status: "pending",
      });
      await recordSupabaseTrace(supabase, {
        employer_id: empId,
        job_id: jobId,
        application_id: appId,
        operation: "question_gen",
        ...qUsage,
      });
      sendAssessmentInviteEmail({
        candidateEmail: resolvedEmail,
        candidateName: resolvedName,
        companyName: String(job.company_name),
        jobTitle: String(job.title),
        matchScore: hybridMatchScore,
        assessmentUrl: `/assessment/${appId}`,
      }).catch(() => undefined);
    }

    await supabase
      .from("employers")
      .update({ screenings_used: screeningsUsed + 1 })
      .eq("id", empId);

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

  const passThreshold = job.pass_threshold ?? PASS_GATE_THRESHOLD;
  const assessLimitSeconds =
    (job.assessment_minutes ?? 12) * 60;
  const qualified = hybridMatchScore >= passThreshold;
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
    recordMemoryTrace({
      employer_id: job.employer_id,
      operation: "question_gen",
      ...qRes.usage,
    });
  }

  recordMemoryTrace({
    employer_id: job.employer_id,
    operation: "resume_eval",
    ...evalRes.usage,
  });
  recordMemoryTrace({
    employer_id: job.employer_id,
    operation: "resume_embedding",
    ...embedRes.usage,
  });

  store.applications.set(appId, {
    id: appId,
    job_id: jobId,
    candidate_name: resolvedName,
    candidate_email: resolvedEmail,
    linkedin_github_url: safeLinkedin,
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
      time_limit_seconds: assessLimitSeconds,
      time_taken_seconds: null,
      tab_switches: 0,
      paste_burst_count: 0,
      overtime_flagged: false,
      technical_score: 0,
      grading_feedback: null,
      status: "pending",
    });

    sendAssessmentInviteEmail({
      candidateEmail: resolvedEmail,
      candidateName: resolvedName,
      companyName: job.company_name,
      jobTitle: job.title,
      matchScore: hybridMatchScore,
      assessmentUrl: `/assessment/${appId}`,
    }).catch(() => undefined);
  }

  if (emp) {
    emp.screenings_used += 1;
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
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  if (supabase) {
    const cfg = getSupabaseServerConfig();
    if (!cfg) throw new HttpError(500, "Storage configuration missing.");

    const { data: app } = await supabase
      .from("applications")
      .select("id, job_id, resume_storage_path")
      .eq("id", applicationId)
      .maybeSingle();

    if (!app) throw new HttpError(404, "Application not found.");
    await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);

    const path = app.resume_storage_path as string | null;
    if (!path) {
      throw new HttpError(404, "No resume file attached to this application.");
    }
    const { data: signedData } = await supabase.storage
      .from(cfg.bucket)
      .createSignedUrl(path, 60);
    if (!signedData?.signedUrl) {
      throw new HttpError(500, "Failed to generate signed resume download URL.");
    }
    return { signed_url: signedData.signedUrl, expires_in_seconds: 60 };
  }

  const store = getMemoryStore();
  const app = store.applications.get(applicationId);
  if (!app) throw new HttpError(404, "Application not found.");
  const job = store.jobs.get(app.job_id);
  if (!job || job.employer_id !== employer.id) {
    throw new HttpError(403, "You do not have permission to access this file.");
  }
  throw new HttpError(404, "No resume file attached to this application.");
}

export async function handleUpdateStage(
  authHeader: string | null,
  applicationId: string,
  stage: ApplicationStage,
  cookieHeader?: string | null
): Promise<{ application_id: string; stage: ApplicationStage }> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner", "recruiter");

  if (!VALID_STAGES.has(stage)) {
    throw new HttpError(400, "Invalid application pipeline stage.");
  }

  if (supabase) {
    const { data: app } = await supabase
      .from("applications")
      .select("id, job_id")
      .eq("id", applicationId)
      .maybeSingle();
    if (!app) throw new HttpError(404, "Application not found.");
    await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);

    await supabase
      .from("applications")
      .update({ stage })
      .eq("id", applicationId);

    await recordSupabaseAudit(supabase, {
      employer,
      action: "candidate.stage_changed",
      entity_type: "application",
      entity_id: applicationId,
      summary: `Moved candidate application ${applicationId} to ${stage}`,
    });

    return { application_id: applicationId, stage };
  }

  const store = getMemoryStore();
  const app = store.applications.get(applicationId);
  if (!app) throw new HttpError(404, "Application not found.");
  const job = store.jobs.get(app.job_id);
  if (!job || job.employer_id !== employer.id) {
    throw new HttpError(
      403,
      "You do not have permission to update this candidate."
    );
  }
  const prevStage = app.stage;
  app.stage = stage;

  recordMemoryAudit({
    employer,
    action: "candidate.stage_changed",
    entity_type: "application",
    entity_id: applicationId,
    summary: `Moved ${app.candidate_name} from ${prevStage} to ${stage}`,
  });

  return { application_id: applicationId, stage };
}

export async function handleBulkUpdateStage(
  authHeader: string | null,
  body: { application_ids?: string[]; stage?: string },
  cookieHeader?: string | null
): Promise<{ updated_count: number; stage: ApplicationStage }> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner", "recruiter");

  const targetStage = String(body.stage ?? "") as ApplicationStage;
  if (!VALID_STAGES.has(targetStage)) {
    throw new HttpError(400, "Invalid target stage.");
  }
  const ids = Array.isArray(body.application_ids)
    ? body.application_ids.map((id) => String(id).trim()).filter(Boolean)
    : [];
  if (ids.length === 0) {
    throw new HttpError(400, "Select at least one candidate application.");
  }

  if (supabase) {
    const employerJobs = await handleListEmployerJobs(authHeader, cookieHeader);
    const ownedJobIds = new Set(employerJobs.map((j) => j.id));
    const { data: apps } = await supabase
      .from("applications")
      .select("id, job_id")
      .in("id", ids);

    const ownedAppIds = (apps ?? [])
      .filter((a) => ownedJobIds.has(String(a.job_id)))
      .map((a) => String(a.id));

    if (ownedAppIds.length > 0) {
      await supabase
        .from("applications")
        .update({ stage: targetStage })
        .in("id", ownedAppIds);
      await recordSupabaseAudit(supabase, {
        employer,
        action: "candidate.bulk_stage_changed",
        entity_type: "application",
        entity_id: null,
        summary: `Bulk-updated ${ownedAppIds.length} candidate(s) to ${targetStage}`,
      });
    }
    return { updated_count: ownedAppIds.length, stage: targetStage };
  }

  const store = getMemoryStore();
  let updatedCount = 0;
  for (const appId of ids) {
    const app = store.applications.get(appId);
    if (!app) continue;
    const job = store.jobs.get(app.job_id);
    if (!job || job.employer_id !== employer.id) continue;
    app.stage = targetStage;
    updatedCount += 1;
  }

  if (updatedCount > 0) {
    recordMemoryAudit({
      employer,
      action: "candidate.bulk_stage_changed",
      entity_type: "application",
      entity_id: null,
      summary: `Bulk-updated ${updatedCount} candidate(s) to ${targetStage}`,
    });
  }

  return { updated_count: updatedCount, stage: targetStage };
}

export async function handleListNotes(
  authHeader: string | null,
  applicationId: string,
  cookieHeader?: string | null
): Promise<ApplicationNote[]> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  if (supabase) {
    const { data: app } = await supabase
      .from("applications")
      .select("id, job_id")
      .eq("id", applicationId)
      .maybeSingle();
    if (!app) throw new HttpError(404, "Application not found.");
    await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);

    const { data: rows } = await supabase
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

  const store = getMemoryStore();
  const app = store.applications.get(applicationId);
  if (!app) throw new HttpError(404, "Application not found.");
  const job = store.jobs.get(app.job_id);
  if (!job || job.employer_id !== employer.id) {
    throw new HttpError(
      403,
      "You do not have permission to access candidate notes."
    );
  }
  return store.notes.get(applicationId) ?? [];
}

export async function handleAddNote(
  authHeader: string | null,
  applicationId: string,
  note: string,
  cookieHeader?: string | null
): Promise<ApplicationNote> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  const cleaned = note.trim();
  if (cleaned.length < 2) {
    throw new HttpError(400, "Note must be at least 2 characters.");
  }
  if (cleaned.length > 4000) {
    throw new HttpError(400, "Note exceeds 4000 character limit.");
  }

  if (supabase) {
    const { data: app } = await supabase
      .from("applications")
      .select("id, job_id")
      .eq("id", applicationId)
      .maybeSingle();
    if (!app) throw new HttpError(404, "Application not found.");
    await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);

    const { data: row, error } = await supabase
      .from("application_notes")
      .insert({
        application_id: applicationId,
        employer_id: employer.id,
        author_email: employer.actor_email,
        note: cleaned,
      })
      .select("*")
      .single();

    if (error || !row) {
      throw new HttpError(500, "Could not save team note.");
    }

    await recordSupabaseAudit(supabase, {
      employer,
      action: "candidate.note_added",
      entity_type: "application",
      entity_id: applicationId,
      summary: `Added evaluation note for application ${applicationId}`,
    });

    return {
      id: String(row.id),
      application_id: String(row.application_id),
      author_email: String(row.author_email),
      note: String(row.note),
      created_at: String(row.created_at),
    };
  }

  const store = getMemoryStore();
  const app = store.applications.get(applicationId);
  if (!app) throw new HttpError(404, "Application not found.");
  const job = store.jobs.get(app.job_id);
  if (!job || job.employer_id !== employer.id) {
    throw new HttpError(
      403,
      "You do not have permission to add notes to this candidate."
    );
  }

  const entry: ApplicationNote = {
    id: crypto.randomUUID(),
    application_id: applicationId,
    author_email: employer.actor_email,
    note: cleaned,
    created_at: new Date().toISOString(),
  };
  const existing = store.notes.get(applicationId) ?? [];
  store.notes.set(applicationId, [entry, ...existing]);

  recordMemoryAudit({
    employer,
    action: "candidate.note_added",
    entity_type: "application",
    entity_id: applicationId,
    summary: `Added evaluation note for ${app.candidate_name}`,
  });

  return entry;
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
      sandbox_language:
        (assess.sandbox_language as string | null) ?? "python",
      sandbox_code: (assess.sandbox_code as string | null) ?? null,
      sandbox_output: (assess.sandbox_output as string | null) ?? null,
      technical_score:
        statusVal === "graded" ? Number(assess.technical_score ?? 0) : null,
      final_score:
        statusVal === "graded" ? Number(app.final_score ?? 0) : null,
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
    sandbox_language: assess.sandbox_language,
    sandbox_code: assess.sandbox_code,
    sandbox_output: assess.sandbox_output,
    technical_score:
      assess.status === "graded" ? assess.technical_score : null,
    final_score: assess.status === "graded" ? app.final_score : null,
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
  const incomingTabs = Math.min(
    500,
    Math.max(0, Math.floor(Number(body.tab_switches ?? 0) || 0))
  );
  const incomingPastes = Math.min(
    500,
    Math.max(0, Math.floor(Number(body.paste_burst_count ?? 0) || 0))
  );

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
  const answers = (Array.isArray(body.answers) ? body.answers : [])
    .slice(0, 10)
    .map((a) => ({
      question_id: Number(a.question_id),
      answer: String(a.answer ?? "").slice(0, 8000),
    }));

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
            .select("id, employer_id, company_name, title, calendly_url")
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
      Math.max(0, Number(body.tab_switches ?? 0) || 0)
    );
    const pasteBursts = Math.max(
      Number(assess.paste_burst_count ?? 0),
      Math.max(0, Number(body.paste_burst_count ?? 0) || 0)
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
      updates.sandbox_code = String(body.sandbox_code).slice(0, 8000);
      if (body.sandbox_output) {
        updates.sandbox_output = String(body.sandbox_output).slice(0, 4000);
      }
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
    if (finalScore >= 80) {
      const { data: empRow } = await supabase
        .from("employers")
        .select("email, calendly_url")
        .eq("id", job.employer_id)
        .maybeSingle();
      const rawCal = job.calendly_url || empRow?.calendly_url;
      autoBookingUrl = sanitizeExternalUrl(
        rawCal ? String(rawCal) : null
      );
      if (empRow?.email) {
        sendShortlistAlertEmail({
          employerEmail: String(empRow.email),
          companyName: String(job.company_name),
          jobTitle: String(job.title),
          candidateName: String(app.candidate_name),
          finalScore,
          technicalScore: techScore,
        }).catch(() => undefined);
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
    Math.max(0, Number(body.tab_switches ?? 0) || 0)
  );
  const pasteBursts = Math.max(
    assess.paste_burst_count,
    Math.max(0, Number(body.paste_burst_count ?? 0) || 0)
  );

  const { data: gradeData, usage } = await gradeAssessment({
    jobTitle: job.title,
    questions: assess.questions,
    answers,
  });
  recordMemoryTrace({
    employer_id: job.employer_id,
    operation: "assessment_grade",
    ...usage,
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
  if (body.sandbox_code) {
    assess.sandbox_language = body.sandbox_language || "python";
    assess.sandbox_code = String(body.sandbox_code).slice(0, 8000);
    if (body.sandbox_output) {
      assess.sandbox_output = String(body.sandbox_output).slice(0, 4000);
    }
  }

  app.technical_score = techScore;
  app.final_score = finalScore;
  app.stage = "Completed";

  const emp = store.employers.get(job.employer_id);
  const autoBookingUrl =
    finalScore >= 80
      ? sanitizeExternalUrl(job.calendly_url || emp?.calendly_url || null)
      : null;

  if (finalScore >= 80 && emp?.email) {
    sendShortlistAlertEmail({
      employerEmail: emp.email,
      companyName: job.company_name,
      jobTitle: job.title,
      candidateName: app.candidate_name,
      finalScore,
      technicalScore: techScore,
    }).catch(() => undefined);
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
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  const langfuseEnabled = Boolean(
    process.env.LANGFUSE_PUBLIC_KEY?.trim() &&
      process.env.LANGFUSE_SECRET_KEY?.trim()
  );
  const e2bEnabled = Boolean(process.env.E2B_API_KEY?.trim());

  if (supabase) {
    const { data: jobRows } = await supabase
      .from("jobs")
      .select("id, title, is_active, pass_threshold")
      .eq("employer_id", employer.id);
    const jobs = jobRows ?? [];
    const jobIds = jobs.map((j) => String(j.id));

    let appRows: Array<Record<string, unknown>> = [];
    if (jobIds.length > 0) {
      const { data } = await supabase
        .from("applications")
        .select("id, job_id, match_score, technical_score, final_score, stage")
        .in("job_id", jobIds);
      appRows = (data ?? []) as Array<Record<string, unknown>>;
    }

    const appIds = appRows.map((a) => String(a.id));
    let cleanSessions = 0;
    let flaggedSessions = 0;
    if (appIds.length > 0) {
      const { data: assessRows } = await supabase
        .from("assessments")
        .select("tab_switches, paste_burst_count, overtime_flagged, status")
        .in("application_id", appIds);
      for (const a of assessRows ?? []) {
        if (String(a.status) !== "graded") continue;
        const flagged =
          Number(a.tab_switches ?? 0) > 0 ||
          Number(a.paste_burst_count ?? 0) > 0 ||
          Boolean(a.overtime_flagged);
        if (flagged) flaggedSessions += 1;
        else cleanSessions += 1;
      }
    }

    let traceRows: Array<Record<string, unknown>> = [];
    try {
      const { data } = await supabase
        .from("ai_traces")
        .select(
          "id, operation, model, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, latency_ms, status, created_at"
        )
        .eq("employer_id", employer.id)
        .order("created_at", { ascending: false })
        .limit(25);
      traceRows = (data ?? []) as Array<Record<string, unknown>>;
    } catch {
      traceRows = [];
    }

    const thresholdByJob = new Map<string, number>();
    for (const j of jobs) {
      thresholdByJob.set(
        String(j.id),
        clampPassThreshold(
          j.pass_threshold as number | undefined,
          PASS_GATE_THRESHOLD
        )
      );
    }

    const totalApps = appRows.length;
    const passedGate = appRows.filter((a) => {
      const thresh =
        thresholdByJob.get(String(a.job_id)) ?? PASS_GATE_THRESHOLD;
      return Number(a.match_score ?? 0) >= thresh;
    }).length;
    const completed = appRows.filter((a) =>
      ["Completed", "Shortlisted"].includes(String(a.stage))
    ).length;
    const shortlisted = appRows.filter(
      (a) => String(a.stage) === "Shortlisted"
    ).length;

    const avgMatch = totalApps
      ? Number(
          (
            appRows.reduce((s, a) => s + Number(a.match_score ?? 0), 0) /
            totalApps
          ).toFixed(1)
        )
      : 0;
    const techList = appRows
      .map((a) => Number(a.technical_score ?? 0))
      .filter((n) => n > 0);
    const avgTech = techList.length
      ? Number(
          (techList.reduce((s, n) => s + n, 0) / techList.length).toFixed(1)
        )
      : 0;
    const avgFinal = totalApps
      ? Number(
          (
            appRows.reduce((s, a) => s + Number(a.final_score ?? 0), 0) /
            totalApps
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
      const sc = Number(a.final_score ?? 0);
      if (sc < 40) buckets[0].count += 1;
      else if (sc < 60) buckets[1].count += 1;
      else if (sc < 80) buckets[2].count += 1;
      else buckets[3].count += 1;
    }

    const jobBreakdown: AnalyticsJobBreakdown[] = jobs.map((j) => {
      const jid = String(j.id);
      const jApps = appRows.filter((a) => String(a.job_id) === jid);
      const thresh = thresholdByJob.get(jid) ?? PASS_GATE_THRESHOLD;
      return {
        job_id: jid,
        title: String(j.title ?? "Role"),
        applicant_count: jApps.length,
        qualified_count: jApps.filter(
          (a) => Number(a.match_score ?? 0) >= thresh
        ).length,
        shortlisted_count: jApps.filter(
          (a) => String(a.stage) === "Shortlisted"
        ).length,
        avg_final_score: jApps.length
          ? Number(
              (
                jApps.reduce((s, a) => s + Number(a.final_score ?? 0), 0) /
                jApps.length
              ).toFixed(1)
            )
          : 0,
      };
    });

    const totalTokens = traceRows.reduce(
      (s, t) => s + Number(t.total_tokens ?? 0),
      0
    );
    const totalCost = Number(
      traceRows
        .reduce((s, t) => s + Number(t.estimated_cost_usd ?? 0), 0)
        .toFixed(6)
    );
    const avgLatency = traceRows.length
      ? Math.floor(
          traceRows.reduce((s, t) => s + Number(t.latency_ms ?? 0), 0) /
            traceRows.length
        )
      : 0;

    const traces: AITraceItem[] = traceRows.map((t) => ({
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

    return {
      total_jobs: jobs.length,
      active_jobs: jobs.filter((j) => Boolean(j.is_active)).length,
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
      clean_sessions_count: cleanSessions,
      flagged_sessions_count: flaggedSessions,
      score_distribution: buckets,
      job_breakdown: jobBreakdown,
      recent_traces: traces,
      langfuse_enabled: langfuseEnabled,
      e2b_enabled: e2bEnabled,
      observability_note: langfuseEnabled
        ? "Langfuse cloud sync active"
        : "Local PostgreSQL ai_traces logging active (set LANGFUSE_PUBLIC_KEY & LANGFUSE_SECRET_KEY to stream to Langfuse)",
    };
  }

  // In-memory mode
  const store = getMemoryStore();
  const jobs = Array.from(store.jobs.values()).filter(
    (j) => j.employer_id === employer.id
  );
  const jobIds = new Set(jobs.map((j) => j.id));
  const apps = Array.from(store.applications.values()).filter((a) =>
    jobIds.has(a.job_id)
  );

  let cleanSessions = 0;
  let flaggedSessions = 0;
  for (const a of apps) {
    const assess = store.assessments.get(a.id);
    if (!assess || assess.status !== "graded") continue;
    if (isFlaggedCandidate(assess)) flaggedSessions += 1;
    else cleanSessions += 1;
  }

  const totalApps = apps.length;
  const passedGate = apps.filter((a) => {
    const thresh = store.jobs.get(a.job_id)?.pass_threshold ?? 70;
    return a.match_score >= thresh;
  }).length;
  const completed = apps.filter((a) =>
    ["Completed", "Shortlisted"].includes(a.stage)
  ).length;
  const shortlisted = apps.filter((a) => a.stage === "Shortlisted").length;

  const avgMatch = totalApps
    ? Number(
        (apps.reduce((s, a) => s + a.match_score, 0) / totalApps).toFixed(1)
      )
    : 0;
  const techList = apps
    .map((a) => a.technical_score)
    .filter((n) => n > 0);
  const avgTech = techList.length
    ? Number((techList.reduce((s, n) => s + n, 0) / techList.length).toFixed(1))
    : 0;
  const avgFinal = totalApps
    ? Number(
        (apps.reduce((s, a) => s + a.final_score, 0) / totalApps).toFixed(1)
      )
    : 0;

  const buckets = [
    { label: "0-39", count: 0 },
    { label: "40-59", count: 0 },
    { label: "60-79", count: 0 },
    { label: "80-100", count: 0 },
  ];
  for (const a of apps) {
    if (a.final_score < 40) buckets[0].count += 1;
    else if (a.final_score < 60) buckets[1].count += 1;
    else if (a.final_score < 80) buckets[2].count += 1;
    else buckets[3].count += 1;
  }

  const jobBreakdown: AnalyticsJobBreakdown[] = jobs.map((j) => {
    const jApps = apps.filter((a) => a.job_id === j.id);
    const thresh = j.pass_threshold ?? 70;
    return {
      job_id: j.id,
      title: j.title,
      applicant_count: jApps.length,
      qualified_count: jApps.filter((a) => a.match_score >= thresh).length,
      shortlisted_count: jApps.filter((a) => a.stage === "Shortlisted").length,
      avg_final_score: jApps.length
        ? Number(
            (
              jApps.reduce((s, a) => s + a.final_score, 0) / jApps.length
            ).toFixed(1)
          )
        : 0,
    };
  });

  const traces: AITraceItem[] = store.traces
    .filter((t) => t.employer_id === employer.id)
    .slice(0, 25)
    .map((t) => ({
      id: t.id,
      operation: t.operation,
      model: t.model,
      prompt_tokens: t.prompt_tokens,
      completion_tokens: t.completion_tokens,
      total_tokens: t.total_tokens,
      estimated_cost_usd: t.estimated_cost_usd,
      latency_ms: t.latency_ms,
      status: t.status,
      created_at: t.created_at,
    }));
  const totalTokens = traces.reduce((s, t) => s + t.total_tokens, 0);
  const totalCost = Number(
    traces.reduce((s, t) => s + t.estimated_cost_usd, 0).toFixed(6)
  );
  const avgLatency = traces.length
    ? Math.floor(
        traces.reduce((s, t) => s + t.latency_ms, 0) / traces.length
      )
    : apps.length
    ? Math.floor(apps.reduce((s, a) => s + a.ai_latency_ms, 0) / apps.length)
    : 0;

  return {
    total_jobs: jobs.length,
    active_jobs: jobs.filter((j) => j.is_active).length,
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
    clean_sessions_count: cleanSessions,
    flagged_sessions_count: flaggedSessions,
    score_distribution: buckets,
    job_breakdown: jobBreakdown,
    recent_traces: traces,
    langfuse_enabled: langfuseEnabled,
    e2b_enabled: e2bEnabled,
    observability_note: langfuseEnabled
      ? "Langfuse cloud sync active"
      : "In-memory AI trace instrumentation active (configure Langfuse + Supabase to persist long-term telemetry)",
  };
}

export async function handleBillingStatus(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<BillingStatus> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  const canManage = employer.role === "owner";
  if (supabase) {
    const { count, error } = await supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("employer_id", employer.id)
      .eq("is_active", true);
    if (error || count === null) throw new HttpError(503, "Could not load workspace usage.");

    const isPro = employer.plan_tier === "pro_monthly";
    let pendingId: string | null = null;
    if (canManage && !isPro) {
      const pending = await supabase.from("billing_requests").select("id")
        .eq("employer_id", employer.id).eq("status", "pending").limit(1);
      if (pending.error) throw new HttpError(503, "Could not load billing requests.");
      pendingId = pending.data?.[0]?.id ?? null;
    }
    return {
      can_manage: canManage,
      storage: "supabase",
      workspace_persistent: true,
      pending_request_id: pendingId,
      company_name: employer.company_name,
      plan_tier: employer.plan_tier,
      active_jobs_count: count,
      max_active_jobs: isPro ? null : 1,
      screenings_used: employer.screenings_used,
      max_screenings: isPro ? null : employer.max_screenings,
      stripe_payment_link: canManage && !isPro && !pendingId
        ? stripeCheckoutUrl(process.env.STRIPE_PAYMENT_LINK, employer.id)
        : null,
      global_price_usd: 49,
      local_price_bdt: 4999,
    };
  }

  const store = getMemoryStore();
  const emp = getOrCreateMemoryEmployer(employer);
  const activeCount = Array.from(store.jobs.values()).filter(
    (j) => j.employer_id === employer.id && j.is_active
  ).length;
  const isPro = emp.plan_tier === "pro_monthly";

  return {
    company_name: emp.company_name,
    plan_tier: emp.plan_tier,
    active_jobs_count: activeCount,
    max_active_jobs: isPro ? null : 1,
    screenings_used: emp.screenings_used,
    max_screenings: isPro ? null : emp.max_screenings,
    can_manage: canManage,
    storage: "local",
    workspace_persistent: false,
    pending_request_id: canManage ? store.billingRequests.find(
      (request) => request.employer_id === employer.id && request.status === "pending"
    )?.id ?? null : null,
    stripe_payment_link: null,
    global_price_usd: 49,
    local_price_bdt: 4999,
  };
}

const VALID_PAYMENT_METHODS = new Set([
  "bkash",
  "nagad",
  "bank_transfer",
  "stripe",
]);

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
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner");

  if (employer.plan_tier === "pro_monthly") {
    throw new HttpError(409, "This workspace already has Pro.");
  }
  if (!body || [body.payment_method, body.contact_phone, body.transaction_reference, body.notes]
    .some((value) => value != null && typeof value !== "string")) {
    throw new HttpError(400, "Billing fields must be text.");
  }
  const paymentMethod = (body.payment_method ?? "bkash").trim().toLowerCase();
  if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
    throw new HttpError(
      400,
      "Invalid payment method. Choose bkash, nagad, bank_transfer, or stripe."
    );
  }

  const phone = (body.contact_phone ?? "").trim();
  if (!/^\+?[0-9() .-]{6,31}$/.test(phone) || phone.replace(/\D/g, "").length < 6) {
    throw new HttpError(400, "Provide a valid contact phone number.");
  }
  const txRef = body.transaction_reference?.trim() || null;
  const notes = body.notes?.trim() || null;
  if ((txRef?.length ?? 0) > 80 || (notes?.length ?? 0) > 500) {
    throw new HttpError(400, "Use up to 80 characters for the reference and 500 for notes.");
  }
  const duplicate = "An upgrade request is already pending. Refresh billing for its reference.";

  if (supabase) {
    const { data: row, error } = await supabase
      .from("billing_requests")
      .insert({
        employer_id: employer.id,
        payment_method: paymentMethod,
        contact_phone: phone,
        transaction_reference: txRef,
        notes,
        status: "pending",
      })
      .select("*")
      .single();

    if (error?.code === "23505") throw new HttpError(409, duplicate);
    if (error || !row) {
      throw new HttpError(500, "Could not submit upgrade request.");
    }

    return {
      id: String(row.id),
      payment_method: String(row.payment_method),
      status: String(row.status),
      message:
        "Request received. Pro access starts after payment verification.",
      created_at: String(row.created_at),
    };
  }

  const store = getMemoryStore();
  if (store.billingRequests.some((item) => item.employer_id === employer.id && item.status === "pending")) {
    throw new HttpError(409, duplicate);
  }
  const reqItem: UpgradeRequestResult = {
    id: crypto.randomUUID(),
    payment_method: paymentMethod,
    status: "pending",
    message:
      "Local preview only. No payment or activation request was sent.",
    created_at: new Date().toISOString(),
  };
  store.billingRequests.push({
    ...reqItem,
    employer_id: employer.id,
    contact_phone: phone,
    transaction_reference: txRef,
    notes,
  });
  recordMemoryAudit({
    employer,
    action: "billing.upgrade_requested",
    entity_type: "billing",
    entity_id: reqItem.id,
    summary: `Submitted Veltrix Pro upgrade request via ${reqItem.payment_method}`,
  });
  return reqItem;
}

export async function handleGetTeamSettings(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<WorkspaceSettings> {
  const { employer } = await authenticateEmployer(authHeader, cookieHeader);
  return {
    id: employer.id,
    company_name: employer.company_name,
    email: employer.email,
    role: employer.role,
    plan_tier: employer.plan_tier,
    calendly_url: sanitizeExternalUrl(employer.calendly_url),
  };
}

export async function handleUpdateTeamSettings(
  authHeader: string | null,
  body: { company_name?: string; calendly_url?: string | null },
  cookieHeader?: string | null
): Promise<WorkspaceSettings> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner");

  const safeCalendly =
    body.calendly_url !== undefined
      ? validateOptionalExternalUrl(body.calendly_url, "Calendar URL")
      : undefined;

  if (supabase) {
    const updates: Record<string, unknown> = {};
    if (body.company_name !== undefined) {
      const cname = body.company_name.trim();
      if (cname.length < 2) {
        throw new HttpError(400, "Company name must be at least 2 characters.");
      }
      updates.company_name = cname;
    }
    if (safeCalendly !== undefined) {
      updates.calendly_url = safeCalendly;
    }

    let nextCompany = employer.company_name;
    let nextCalendly = employer.calendly_url;

    if (Object.keys(updates).length > 0) {
      const { data } = await supabase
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

    return {
      id: employer.id,
      company_name: nextCompany,
      email: employer.email,
      role: employer.role,
      plan_tier: employer.plan_tier,
      calendly_url: sanitizeExternalUrl(nextCalendly),
    };
  }

  const emp = getOrCreateMemoryEmployer(employer);
  if (body.company_name !== undefined) {
    const cname = body.company_name.trim();
    if (cname.length < 2) {
      throw new HttpError(400, "Company name must be at least 2 characters.");
    }
    emp.company_name = cname;
    for (const job of getMemoryStore().jobs.values()) {
      if (job.employer_id === emp.id) {
        job.company_name = cname;
      }
    }
  }
  if (safeCalendly !== undefined) {
    emp.calendly_url = safeCalendly;
  }

  recordMemoryAudit({
    employer,
    action: "workspace.settings_updated",
    entity_type: "workspace",
    entity_id: emp.id,
    summary: `Updated workspace settings for ${emp.company_name}`,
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

export async function handleListTeamMembers(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<TeamMember[]> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  if (supabase) {
    const { data: rows } = await supabase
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

  return getMemoryStore().teamMembers.get(employer.id) ?? [];
}

export async function handleInviteTeamMember(
  authHeader: string | null,
  body: { email?: string; role?: string },
  cookieHeader?: string | null
): Promise<TeamMember> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner");

  const email = (body.email ?? "").trim().toLowerCase();
  if (!email.includes("@")) {
    throw new HttpError(400, "Provide a valid teammate email address.");
  }
  if (email === employer.email.toLowerCase()) {
    throw new HttpError(400, "You are already the owner of this workspace.");
  }
  const role = (body.role ?? "reviewer").trim() as "recruiter" | "reviewer";
  if (!VALID_MEMBER_ROLES.has(role)) {
    throw new HttpError(
      400,
      "Role must be either 'recruiter' or 'reviewer'."
    );
  }

  if (supabase) {
    const { data: existing } = await supabase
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

    const { data: row, error } = await supabase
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

    return {
      id: String(row.id),
      employer_id: String(row.employer_id),
      email: String(row.email),
      role: row.role as "owner" | "recruiter" | "reviewer",
      status: String(row.status),
      created_at: String(row.created_at),
    };
  }

  const store = getMemoryStore();
  const list = store.teamMembers.get(employer.id) ?? [];
  if (list.some((m) => m.email.toLowerCase() === email)) {
    throw new HttpError(
      409,
      "This teammate is already invited to your workspace."
    );
  }

  const member: TeamMember = {
    id: crypto.randomUUID(),
    employer_id: employer.id,
    email,
    role,
    status: "invited",
    created_at: new Date().toISOString(),
  };
  store.teamMembers.set(employer.id, [...list, member]);

  recordMemoryAudit({
    employer,
    action: "team.member_invited",
    entity_type: "team_member",
    entity_id: member.id,
    summary: `Invited ${email} with role '${role}'`,
  });

  return member;
}

export async function handleUpdateTeamMemberRole(
  authHeader: string | null,
  memberId: string,
  body: { role?: string },
  cookieHeader?: string | null
): Promise<TeamMember> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner");

  const nextRole = String(body.role ?? "").trim() as "recruiter" | "reviewer";
  if (!VALID_MEMBER_ROLES.has(nextRole)) {
    throw new HttpError(
      400,
      "Role must be either 'recruiter' or 'reviewer'."
    );
  }

  if (supabase) {
    const { data: row } = await supabase
      .from("employer_members")
      .select("id, employer_id")
      .eq("id", memberId)
      .maybeSingle();

    if (!row || String(row.employer_id) !== employer.id) {
      throw new HttpError(404, "Workspace member not found.");
    }

    const { data: updated, error } = await supabase
      .from("employer_members")
      .update({ role: nextRole })
      .eq("id", memberId)
      .select("*")
      .single();

    if (error || !updated) {
      throw new HttpError(500, "Could not update teammate role.");
    }

    return {
      id: String(updated.id),
      employer_id: String(updated.employer_id),
      email: String(updated.email),
      role: updated.role as "owner" | "recruiter" | "reviewer",
      status: String(updated.status),
      created_at: String(updated.created_at),
    };
  }

  const store = getMemoryStore();
  const list = store.teamMembers.get(employer.id) ?? [];
  const member = list.find((m) => m.id === memberId);
  if (!member) {
    throw new HttpError(404, "Workspace member not found.");
  }
  member.role = nextRole;

  recordMemoryAudit({
    employer,
    action: "team.role_updated",
    entity_type: "team_member",
    entity_id: member.id,
    summary: `Updated ${member.email} workspace role to '${nextRole}'`,
  });

  return member;
}

export async function handleRemoveTeamMember(
  authHeader: string | null,
  memberId: string,
  cookieHeader?: string | null
): Promise<void> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner");

  if (supabase) {
    const { data: row } = await supabase
      .from("employer_members")
      .select("id, employer_id")
      .eq("id", memberId)
      .maybeSingle();

    if (!row || String(row.employer_id) !== employer.id) {
      throw new HttpError(404, "Workspace member not found.");
    }

    await supabase.from("employer_members").delete().eq("id", memberId);
    return;
  }

  const store = getMemoryStore();
  const list = store.teamMembers.get(employer.id) ?? [];
  const idx = list.findIndex((m) => m.id === memberId);
  if (idx === -1) {
    throw new HttpError(404, "Workspace member not found.");
  }
  const [removed] = list.splice(idx, 1);
  store.teamMembers.set(employer.id, list);

  recordMemoryAudit({
    employer,
    action: "team.member_removed",
    entity_type: "team_member",
    entity_id: memberId,
    summary: `Removed ${removed.email} from workspace`,
  });
}

export async function handleListAuditLogs(
  authHeader: string | null,
  actionFilter: string | null,
  cookieHeader?: string | null
): Promise<AuditLogItem[]> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );

  const filterLower = (actionFilter ?? "").trim().toLowerCase();

  if (supabase) {
    try {
      const { data } = await supabase
        .from("audit_logs")
        .select("*")
        .eq("employer_id", employer.id)
        .order("created_at", { ascending: false })
        .limit(200);
      const rows = (data ?? []).map((r) => ({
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
      if (!filterLower || filterLower === "all") return rows;
      return rows.filter(
        (l) =>
          l.entity_type.toLowerCase() === filterLower ||
          l.action.toLowerCase().includes(filterLower)
      );
    } catch {
      return [];
    }
  }

  const logs = getMemoryStore().auditLogs.filter(
    (l) => l.employer_id === employer.id
  );
  if (!filterLower || filterLower === "all") {
    return logs;
  }
  return logs.filter(
    (l) =>
      l.entity_type.toLowerCase() === filterLower ||
      l.action.toLowerCase().includes(filterLower)
  );
}

export async function handleExportAuditCsv(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<string> {
  const logs = await handleListAuditLogs(authHeader, null, cookieHeader);
  const header = [
    "Timestamp",
    "Actor Email",
    "Actor Role",
    "Action",
    "Entity Type",
    "Entity ID",
    "Summary",
  ]
    .map(escapeCsvCell)
    .join(",");

  const rows = logs.map((entry) =>
    [
      entry.created_at,
      entry.actor_email,
      entry.actor_role,
      entry.action,
      entry.entity_type,
      entry.entity_id ?? "",
      entry.summary,
    ]
      .map(escapeCsvCell)
      .join(",")
  );
  return [header, ...rows].join("\n");
}

export async function handleDeleteAccount(
  authHeader: string | null,
  cookieHeader?: string | null
): Promise<{ ok: true; deleted_employer_id: string }> {
  const { supabase, employer } = await authenticateEmployer(
    authHeader,
    cookieHeader
  );
  requireRole(employer, "owner");

  if (supabase) {
    const { data: jobs } = await supabase
      .from("jobs")
      .select("id")
      .eq("employer_id", employer.id);
    const jobIds = (jobs ?? []).map((j) => String(j.id));

    if (jobIds.length > 0) {
      const { data: apps } = await supabase
        .from("applications")
        .select("id, resume_storage_path")
        .in("job_id", jobIds);
      const storagePaths = (apps ?? [])
        .map((a) => a.resume_storage_path as string | null)
        .filter((p): p is string => Boolean(p));
      if (storagePaths.length > 0) {
        const cfg = getSupabaseServerConfig();
        if (cfg) {
          await supabase.storage
            .from(cfg.bucket)
            .remove(storagePaths)
            .catch(() => undefined);
        }
      }
      await supabase.from("jobs").delete().eq("employer_id", employer.id);
    }

    await supabase.from("audit_logs").delete().eq("employer_id", employer.id);
    await supabase
      .from("billing_requests")
      .delete()
      .eq("employer_id", employer.id);
    await supabase
      .from("employer_members")
      .delete()
      .eq("employer_id", employer.id);
    await supabase.from("employers").delete().eq("id", employer.id);
    await supabase.auth.admin
      .deleteUser(employer.actor_user_id)
      .catch(() => undefined);

    return { ok: true, deleted_employer_id: employer.id };
  }

  const store = getMemoryStore();
  const ownedJobIds = new Set(
    Array.from(store.jobs.values())
      .filter((j) => j.employer_id === employer.id)
      .map((j) => j.id)
  );

  for (const jobId of ownedJobIds) {
    store.jobs.delete(jobId);
  }
  for (const [appId, app] of Array.from(store.applications.entries())) {
    if (ownedJobIds.has(app.job_id)) {
      store.applications.delete(appId);
      store.assessments.delete(appId);
      store.notes.delete(appId);
    }
  }
  store.billingRequests = store.billingRequests.filter((item) => item.employer_id !== employer.id);
  store.teamMembers.delete(employer.id);
  store.auditLogs = store.auditLogs.filter(
    (entry) => entry.employer_id !== employer.id
  );
  for (const [email, acc] of Array.from(store.accounts.entries())) {
    if (acc.employer_id === employer.id) {
      store.accounts.delete(email);
    }
  }
  store.employers.delete(employer.id);
  markEmployerDeleted(employer.id);

  const activeToken = extractLocalSessionToken(authHeader, cookieHeader);
  revokeLocalSessionToken(activeToken);

  return { ok: true, deleted_employer_id: employer.id };
}

export function mapErrorToResponse(err: unknown): {
  status: number;
  detail: string;
  correlation_id?: string;
} {
  if (err instanceof HttpError || err instanceof AuthHttpError) {
    return { status: err.status, detail: err.message };
  }
  const correlationId = crypto.randomUUID();
  if (err instanceof Error) {
    console.error(
      `[VeltrixHire API] [${correlationId}] Unhandled internal error:`,
      err.name
    );
  }
  return {
    status: 500,
    detail: "Internal server error.",
    correlation_id: correlationId,
  };
}

export { toLeaderboardCandidate };
