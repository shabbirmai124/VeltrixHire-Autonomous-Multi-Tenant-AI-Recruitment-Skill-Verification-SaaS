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
import { buildV1HealthPayload } from "@/lib/server/health";
import {
  extractResumeDocument,
  ResumeValidationError,
} from "@/lib/server/pdf";
import {
  executeCandidateCode,
  SandboxValidationError,
} from "@/lib/server/sandbox";
import { getMemoryStore, toLeaderboardCandidate } from "@/lib/server/store";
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
  AnalyticsOverview,
  ApplicationApplyResult,
  ApplicationNote,
  ApplicationStage,
  AssessmentLobbyData,
  AssessmentStartData,
  AssessmentSubmitResult,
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
      .select(
        "id, company_name, title, department, experience_level, location, salary_range, employment_type, description, required_skills, is_active, created_at"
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
        "id, company_name, title, department, experience_level, location, salary_range, employment_type, description, required_skills, is_active, created_at"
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
  }
): Promise<JobPolishResult> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Sign in with Supabase configured to create jobs.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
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

  await recordSupabaseTrace(supabase, {
    employer_id: employer.id,
    operation: "job_polish",
    model: usage.model,
    prompt_tokens: usage.prompt_tokens,
    completion_tokens: usage.completion_tokens,
    latency_ms: usage.latency_ms,
  });

  return {
    polished_description: data.polished_description,
    suggested_skills: data.suggested_skills,
    ai_latency_ms: usage.latency_ms,
  };
}

export async function handleListEmployerJobs(
  authHeader: string | null
): Promise<EmployerJob[]> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Sign in with Supabase configured to access jobs.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);

  const { data: jobRows } = await supabase
    .from("jobs")
    .select(
      "id, employer_id, company_name, title, department, experience_level, location, salary_range, employment_type, calendly_url, description, required_skills, is_active, created_at"
    )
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
  for (const app of appRows ?? []) {
    const jid = String(app.job_id);
    totalCounts.set(jid, (totalCounts.get(jid) ?? 0) + 1);
    if (Number(app.match_score ?? 0) >= PASS_GATE_THRESHOLD) {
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
  }
): Promise<EmployerJob> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Sign in with Supabase configured to publish jobs.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
  requireRole(employer, "owner", "recruiter");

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

  const expLevel = (body.experience_level ?? "Mid-Senior").trim();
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
      department: (body.department ?? "Engineering").trim() || "Engineering",
      experience_level: expLevel || "Mid-Senior",
      location: (body.location ?? "Remote").trim() || "Remote",
      salary_range: body.salary_range?.trim() || null,
      employment_type: (body.employment_type ?? "Full-time").trim() || "Full-time",
      calendly_url: body.calendly_url?.trim() || null,
      description,
      required_skills: skills,
      job_embedding: jobEmbedding,
      is_active: true,
    })
    .select("*")
    .single();

  if (error || !row) {
    throw new HttpError(500, error?.message || "Failed to create job.");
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
    location?: string;
    salary_range?: string | null;
    calendly_url?: string | null;
  }
): Promise<EmployerJob> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
  requireRole(employer, "owner", "recruiter");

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
  if (body.title !== undefined) updates.title = body.title.trim();
  if (body.location !== undefined) updates.location = body.location.trim();
  if (body.salary_range !== undefined)
    updates.salary_range = body.salary_range?.trim() || null;
  if (body.calendly_url !== undefined)
    updates.calendly_url = body.calendly_url?.trim() || null;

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
    is_active: Boolean(updated.is_active),
    applicant_count: 0,
    qualified_count: 0,
    created_at: String(updated.created_at),
  };
}

export async function handleJobLeaderboard(
  authHeader: string | null,
  jobId: string
): Promise<LeaderboardData> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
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
  body: { query?: string; limit?: number }
): Promise<SemanticSearchMatch[]> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
  await requireSupabaseJobOwner(supabase, jobId, employer.id);

  const query = (body.query ?? "").trim();
  if (query.length < 3) {
    throw new HttpError(400, "Query must be at least 3 characters.");
  }
  const limit = Math.min(50, Math.max(1, Number(body.limit ?? 10)));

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
  jobId: string
): Promise<string> {
  const board = await handleJobLeaderboard(authHeader, jobId);
  const esc = (val: unknown) => `"${String(val ?? "").replaceAll('"', '""')}"`;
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
    .map(esc)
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
      .map(esc)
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
  const linkedinUrl = String(formData.get("linkedin_github_url") ?? "");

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

    const qualified = hybridMatchScore >= PASS_GATE_THRESHOLD;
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
        linkedin_github_url: linkedinUrl.trim() || null,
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
        time_limit_seconds: ASSESSMENT_TIME_LIMIT_SECONDS,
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

  const qualified = hybridMatchScore >= PASS_GATE_THRESHOLD;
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
  }

  store.applications.set(appId, {
    id: appId,
    job_id: jobId,
    candidate_name: resolvedName,
    candidate_email: resolvedEmail,
    linkedin_github_url: linkedinUrl.trim() || null,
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
      time_limit_seconds: ASSESSMENT_TIME_LIMIT_SECONDS,
      time_taken_seconds: null,
      tab_switches: 0,
      paste_burst_count: 0,
      overtime_flagged: false,
      technical_score: 0,
      grading_feedback: null,
      status: "pending",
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
  applicationId: string
): Promise<SignedUrlResponse> {
  const supabase = getSupabaseAdminClient();
  const cfg = getSupabaseServerConfig();
  if (!supabase || !cfg) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);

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

export async function handleUpdateStage(
  authHeader: string | null,
  applicationId: string,
  stage: ApplicationStage
): Promise<{ application_id: string; stage: ApplicationStage }> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
  requireRole(employer, "owner", "recruiter");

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

  return { application_id: applicationId, stage };
}

export async function handleListNotes(
  authHeader: string | null,
  applicationId: string
): Promise<ApplicationNote[]> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);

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

export async function handleAddNote(
  authHeader: string | null,
  applicationId: string,
  note: string
): Promise<ApplicationNote> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);

  const { data: app } = await supabase
    .from("applications")
    .select("id, job_id")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) throw new HttpError(404, "Application not found.");
  await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);

  const cleaned = note.trim();
  if (cleaned.length < 2) {
    throw new HttpError(400, "Note must be at least 2 characters.");
  }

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
    if (finalScore >= 80) {
      const { data: empRow } = await supabase
        .from("employers")
        .select("calendly_url")
        .eq("id", job.employer_id)
        .maybeSingle();
      const rawCal = job.calendly_url || empRow?.calendly_url;
      if (rawCal && String(rawCal).trim()) {
        autoBookingUrl = String(rawCal).trim();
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
  if (body.sandbox_code) {
    assess.sandbox_language = body.sandbox_language || "python";
    assess.sandbox_code = body.sandbox_code;
    if (body.sandbox_output) assess.sandbox_output = body.sandbox_output;
  }

  app.technical_score = techScore;
  app.final_score = finalScore;
  app.stage = "Completed";

  const emp = store.employers.get(job.employer_id);
  const autoBookingUrl =
    finalScore >= 80 ? job.calendly_url || emp?.calendly_url || null : null;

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
  authHeader: string | null
): Promise<AnalyticsOverview> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);

  const { data: jobRows } = await supabase
    .from("jobs")
    .select("id, is_active")
    .eq("employer_id", employer.id);
  const jobs = jobRows ?? [];
  const jobIds = jobs.map((j) => String(j.id));

  let appRows: Array<Record<string, unknown>> = [];
  if (jobIds.length > 0) {
    const { data } = await supabase
      .from("applications")
      .select("id, match_score, technical_score, final_score, stage")
      .in("job_id", jobIds);
    appRows = (data ?? []) as Array<Record<string, unknown>>;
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

  const totalApps = appRows.length;
  const passedGate = appRows.filter(
    (a) => Number(a.match_score ?? 0) >= 70
  ).length;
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

  const langfuseEnabled = Boolean(
    process.env.LANGFUSE_PUBLIC_KEY?.trim() &&
      process.env.LANGFUSE_SECRET_KEY?.trim()
  );
  const e2bEnabled = Boolean(process.env.E2B_API_KEY?.trim());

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
    score_distribution: buckets,
    recent_traces: traces,
    langfuse_enabled: langfuseEnabled,
    e2b_enabled: e2bEnabled,
    observability_note: langfuseEnabled
      ? "Langfuse cloud sync active"
      : "Local PostgreSQL ai_traces logging active (set LANGFUSE_PUBLIC_KEY & LANGFUSE_SECRET_KEY to stream to Langfuse)",
  };
}

export async function handleBillingStatus(
  authHeader: string | null
): Promise<BillingStatus> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);

  const { data: activeRows } = await supabase
    .from("jobs")
    .select("id")
    .eq("employer_id", employer.id)
    .eq("is_active", true);

  const isPro = employer.plan_tier === "pro_monthly";
  return {
    company_name: employer.company_name,
    plan_tier: employer.plan_tier,
    active_jobs_count: (activeRows ?? []).length,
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
  }
): Promise<UpgradeRequestResult> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
  requireRole(employer, "owner");

  const phone = (body.contact_phone ?? "").trim();
  if (phone.length < 6) {
    throw new HttpError(400, "Provide a valid contact phone number.");
  }

  const { data: row, error } = await supabase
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
  authHeader: string | null
): Promise<WorkspaceSettings> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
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
  body: { company_name?: string; calendly_url?: string | null }
): Promise<WorkspaceSettings> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
  requireRole(employer, "owner");

  const updates: Record<string, unknown> = {};
  if (body.company_name !== undefined) {
    updates.company_name = body.company_name.trim();
  }
  if (body.calendly_url !== undefined) {
    updates.calendly_url = body.calendly_url?.trim() || null;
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
    calendly_url: nextCalendly,
  };
}

export async function handleListTeamMembers(
  authHeader: string | null
): Promise<TeamMember[]> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);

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

export async function handleInviteTeamMember(
  authHeader: string | null,
  body: { email?: string; role?: "recruiter" | "reviewer" }
): Promise<TeamMember> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
  requireRole(employer, "owner");

  const email = (body.email ?? "").trim().toLowerCase();
  if (!email.includes("@")) {
    throw new HttpError(400, "Provide a valid teammate email address.");
  }
  if (email === employer.email.toLowerCase()) {
    throw new HttpError(400, "You are already the owner of this workspace.");
  }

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
      role: body.role || "reviewer",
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

export async function handleRemoveTeamMember(
  authHeader: string | null,
  memberId: string
): Promise<void> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new HttpError(401, "Authentication required.");
  }
  const employer = await authenticateEmployerFromSupabase(supabase, authHeader);
  requireRole(employer, "owner");

  const { data: row } = await supabase
    .from("employer_members")
    .select("id, employer_id")
    .eq("id", memberId)
    .maybeSingle();

  if (!row || String(row.employer_id) !== employer.id) {
    throw new HttpError(404, "Workspace member not found.");
  }

  await supabase.from("employer_members").delete().eq("id", memberId);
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
