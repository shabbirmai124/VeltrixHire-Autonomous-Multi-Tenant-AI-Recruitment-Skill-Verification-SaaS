import crypto from "node:crypto";
import {
  buildDemoWorkspace,
  DEMO_EMPLOYER_ID,
  DEMO_JOB_BACKEND_ID,
  DEMO_JOB_FULLSTACK_ID,
  DEMO_JOB_SYSTEMS_ID,
  DEMO_PENDING_ASSESSMENT_ID,
  DEMO_PENDING_ASSESSMENT_QUESTIONS,
} from "@/lib/server/demo-data";
import type { TechnicalQuestionInternal } from "@/lib/server/ai";
import { deterministicEmbedding } from "@/lib/server/vector";
import type {
  AITraceItem,
  ApplicationNote,
  ApplicationStage,
  AuditLogItem,
  EmployerJob,
  LeaderboardCandidate,
  TeamMember,
  UpgradeRequestResult,
} from "@/lib/types";

export interface StoredJob extends EmployerJob {
  job_embedding: number[];
}

export interface StoredApplication {
  id: string;
  job_id: string;
  candidate_name: string;
  candidate_email: string;
  linkedin_github_url: string | null;
  resume_storage_path: string | null;
  resume_text: string;
  years_of_experience: number;
  strongest_project: string | null;
  education: string | null;
  extracted_skills: string[];
  resume_embedding: number[];
  semantic_similarity: number;
  rubric_score: number;
  match_score: number;
  technical_score: number;
  final_score: number;
  matched_strengths: string[];
  missing_gaps: string[];
  ai_reasoning_summary: string | null;
  ai_latency_ms: number;
  stage: ApplicationStage;
  created_at: string;
}

export interface StoredAssessment {
  application_id: string;
  questions: TechnicalQuestionInternal[];
  answers: Array<{ question_id: number; answer: string }>;
  question_evaluations: Array<{
    question_id: number;
    score: number;
    critique: string;
  }>;
  sandbox_language: string;
  sandbox_code: string | null;
  sandbox_output: string | null;
  assessment_started_at: string | null;
  submitted_at: string | null;
  time_limit_seconds: number;
  time_taken_seconds: number | null;
  tab_switches: number;
  paste_burst_count: number;
  overtime_flagged: boolean;
  technical_score: number;
  grading_feedback: string | null;
  status: "pending" | "in_progress" | "submitted" | "graded";
}

export interface StoredEmployer {
  id: string;
  company_name: string;
  email: string;
  plan_tier: "free_pilot" | "pro_monthly";
  max_screenings: number;
  screenings_used: number;
  calendly_url: string | null;
}

export interface StoredLocalAccount {
  id: string;
  employer_id: string;
  email: string;
  company_name: string;
  role: "owner" | "recruiter" | "reviewer";
  password_salt: string;
  password_hash: string;
  created_at: string;
}

export interface VeltrixMemoryStore {
  employers: Map<string, StoredEmployer>;
  accounts: Map<string, StoredLocalAccount>;
  jobs: Map<string, StoredJob>;
  applications: Map<string, StoredApplication>;
  assessments: Map<string, StoredAssessment>;
  notes: Map<string, ApplicationNote[]>;
  traces: Array<AITraceItem & { employer_id: string }>;
  auditLogs: AuditLogItem[];
  teamMembers: Map<string, TeamMember[]>;
  billingRequests: UpgradeRequestResult[];
}

declare global {
  var __veltrixMemoryStore: VeltrixMemoryStore | undefined;
}

export const DEMO_ACCOUNT_EMAIL = "talent@acmecloud.dev";
export const DEMO_ACCOUNT_PASSWORD = "VeltrixDemo2026!";

function seedMemoryStore(): VeltrixMemoryStore {
  const demo = buildDemoWorkspace();
  const employers = new Map<string, StoredEmployer>();
  const accounts = new Map<string, StoredLocalAccount>();
  const jobs = new Map<string, StoredJob>();
  const applications = new Map<string, StoredApplication>();
  const assessments = new Map<string, StoredAssessment>();
  const notes = new Map<string, ApplicationNote[]>();
  const teamMembers = new Map<string, TeamMember[]>();
  const traces: Array<AITraceItem & { employer_id: string }> = [];

  const demoSalt = crypto.randomBytes(16).toString("hex");
  const demoHash = crypto
    .scryptSync(DEMO_ACCOUNT_PASSWORD, demoSalt, 64)
    .toString("hex");
  accounts.set(DEMO_ACCOUNT_EMAIL, {
    id: DEMO_EMPLOYER_ID,
    employer_id: DEMO_EMPLOYER_ID,
    email: DEMO_ACCOUNT_EMAIL,
    company_name: demo.company_name,
    role: "owner",
    password_salt: demoSalt,
    password_hash: demoHash,
    created_at: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
  });

  teamMembers.set(DEMO_EMPLOYER_ID, [
    {
      id: "33333333-3333-4333-8333-333333333301",
      employer_id: DEMO_EMPLOYER_ID,
      email: "rafiq.lead@acmecloud.dev",
      role: "reviewer",
      status: "active",
      created_at: new Date(Date.now() - 36 * 3600 * 1000).toISOString(),
    },
    {
      id: "33333333-3333-4333-8333-333333333302",
      employer_id: DEMO_EMPLOYER_ID,
      email: "maya.talent@acmecloud.dev",
      role: "recruiter",
      status: "active",
      created_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    },
  ]);

  let totalApplicationsCount = 0;

  for (const job of demo.jobs) {
    const board = demo.leaderboards[job.id];
    if (board) {
      totalApplicationsCount += board.candidates.length;
    }

    employers.set(job.employer_id, {
      id: job.employer_id,
      company_name: job.company_name,
      email: DEMO_ACCOUNT_EMAIL,
      plan_tier: "pro_monthly",
      max_screenings: 9999,
      screenings_used: totalApplicationsCount,
      calendly_url: "https://calendly.com/acme-cloud/engineering-final",
    });

    const embedInput = `${job.title} (${job.experience_level})\nSkills: ${job.required_skills.join(
      ", "
    )}\n${job.description}`;
    jobs.set(job.id, {
      ...job,
      job_embedding: deterministicEmbedding(embedInput),
    });

    if (board) {
      for (const c of board.candidates) {
        const resumeSummary = `${c.candidate_name} ${c.extracted_skills.join(
          " "
        )} ${c.strongest_project ?? ""} ${c.education ?? ""}`;
        applications.set(c.id, {
          id: c.id,
          job_id: job.id,
          candidate_name: c.candidate_name,
          candidate_email: c.candidate_email,
          linkedin_github_url: c.linkedin_github_url,
          resume_storage_path: null,
          resume_text: resumeSummary,
          years_of_experience: c.years_of_experience,
          strongest_project: c.strongest_project,
          education: c.education,
          extracted_skills: c.extracted_skills,
          resume_embedding: deterministicEmbedding(resumeSummary),
          semantic_similarity: c.semantic_similarity,
          rubric_score: c.rubric_score,
          match_score: c.match_score,
          technical_score: c.technical_score,
          final_score: c.final_score,
          matched_strengths: c.matched_strengths,
          missing_gaps: c.missing_gaps,
          ai_reasoning_summary: c.ai_reasoning_summary,
          ai_latency_ms: c.ai_latency_ms,
          stage: c.stage,
          created_at: c.created_at,
        });

        if (c.assessment_status === "pending") {
          const questions =
            c.id === DEMO_PENDING_ASSESSMENT_ID
              ? DEMO_PENDING_ASSESSMENT_QUESTIONS
              : [
                  {
                    id: 1,
                    question: `Walk through how you prevent race conditions and duplicate side effects in ${c.extracted_skills[0] ?? "production services"}.`,
                    expected_concepts: ["idempotency", "locking", "retries"],
                  },
                  {
                    id: 2,
                    question: `How do you enforce multi-tenant data isolation in PostgreSQL and diagnose p99 latency spikes?`,
                    expected_concepts: ["RLS", "indexing", "connection pooling"],
                  },
                  {
                    id: 3,
                    question: `Design bounded timeouts and graceful degradation when an upstream AI endpoint degrades.`,
                    expected_concepts: ["timeouts", "backoff", "fallback"],
                  },
                ];
          assessments.set(c.id, {
            application_id: c.id,
            questions,
            answers: [],
            question_evaluations: [],
            sandbox_language: "python",
            sandbox_code: null,
            sandbox_output: null,
            assessment_started_at: null,
            submitted_at: null,
            time_limit_seconds: 720,
            time_taken_seconds: null,
            tab_switches: 0,
            paste_burst_count: 0,
            overtime_flagged: false,
            technical_score: 0,
            grading_feedback: null,
            status: "pending",
          });
        } else if (c.assessment_status) {
          assessments.set(c.id, {
            application_id: c.id,
            questions: c.question_evaluations.map((q) => ({
              id: q.question_id,
              question: q.question,
              expected_concepts: ["architecture", "tradeoffs"],
            })),
            answers: c.question_evaluations.map((q) => ({
              question_id: q.question_id,
              answer: q.answer,
            })),
            question_evaluations: c.question_evaluations.map((q) => ({
              question_id: q.question_id,
              score: q.score,
              critique: q.critique,
            })),
            sandbox_language: "python",
            sandbox_code: null,
            sandbox_output: null,
            assessment_started_at: c.created_at,
            submitted_at: c.created_at,
            time_limit_seconds: 720,
            time_taken_seconds: c.time_taken_seconds,
            tab_switches: c.tab_switches,
            paste_burst_count: c.paste_burst_count,
            overtime_flagged: c.overtime_flagged,
            technical_score: c.technical_score,
            grading_feedback: c.grading_feedback,
            status: "graded",
          });
        }
      }
    }
  }

  notes.set("22222222-2222-4222-8222-222222222201", [
    {
      id: "44444444-4444-4444-8444-444444444401",
      application_id: "22222222-2222-4222-8222-222222222201",
      author_email: "rafiq.lead@acmecloud.dev",
      note: "Strongest pgvector & idempotency reasoning in this cohort. Recommended for final systems architecture round.",
      created_at: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
    },
  ]);

  notes.set("22222222-2222-4222-8222-222222222212", [
    {
      id: "44444444-4444-4444-8444-444444444402",
      application_id: "22222222-2222-4222-8222-222222222212",
      author_email: "maya.talent@acmecloud.dev",
      note: "Calendly link dispatched automatically after 91.8 composite verification score.",
      created_at: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
    },
  ]);

  const now = Date.now();
  traces.push(
    {
      id: "55555555-5555-4555-8555-555555555501",
      employer_id: DEMO_EMPLOYER_ID,
      operation: "assessment_grade",
      model: "gemini-2.5-flash",
      prompt_tokens: 1420,
      completion_tokens: 390,
      total_tokens: 1810,
      estimated_cost_usd: 0.000224,
      latency_ms: 2050,
      status: "ok",
      created_at: new Date(now - 2 * 3600 * 1000).toISOString(),
    },
    {
      id: "55555555-5555-4555-8555-555555555502",
      employer_id: DEMO_EMPLOYER_ID,
      operation: "question_gen",
      model: "gemini-2.5-flash",
      prompt_tokens: 1180,
      completion_tokens: 310,
      total_tokens: 1490,
      estimated_cost_usd: 0.000182,
      latency_ms: 1980,
      status: "ok",
      created_at: new Date(now - 5 * 3600 * 1000).toISOString(),
    },
    {
      id: "55555555-5555-4555-8555-555555555503",
      employer_id: DEMO_EMPLOYER_ID,
      operation: "resume_eval",
      model: "gemini-2.5-flash",
      prompt_tokens: 1640,
      completion_tokens: 280,
      total_tokens: 1920,
      estimated_cost_usd: 0.000207,
      latency_ms: 2140,
      status: "ok",
      created_at: new Date(now - 9 * 3600 * 1000).toISOString(),
    },
    {
      id: "55555555-5555-4555-8555-555555555504",
      employer_id: DEMO_EMPLOYER_ID,
      operation: "resume_embedding",
      model: "gemini-embedding-001",
      prompt_tokens: 610,
      completion_tokens: 0,
      total_tokens: 610,
      estimated_cost_usd: 0.000046,
      latency_ms: 340,
      status: "ok",
      created_at: new Date(now - 12 * 3600 * 1000).toISOString(),
    },
    {
      id: "55555555-5555-4555-8555-555555555505",
      employer_id: DEMO_EMPLOYER_ID,
      operation: "job_embedding",
      model: "gemini-embedding-001",
      prompt_tokens: 310,
      completion_tokens: 0,
      total_tokens: 310,
      estimated_cost_usd: 0.000023,
      latency_ms: 290,
      status: "ok",
      created_at: new Date(now - 22 * 3600 * 1000).toISOString(),
    }
  );

  // Keep unused demo job ID constants referenced if needed cleanly
  void DEMO_JOB_BACKEND_ID;
  void DEMO_JOB_FULLSTACK_ID;
  void DEMO_JOB_SYSTEMS_ID;

  const auditLogs: AuditLogItem[] = [
    {
      id: "66666666-6666-4666-8666-666666666601",
      employer_id: DEMO_EMPLOYER_ID,
      actor_email: "maya.talent@acmecloud.dev",
      actor_role: "recruiter",
      action: "candidate.stage_changed",
      entity_type: "application",
      entity_id: "22222222-2222-4222-8222-222222222212",
      summary: "Moved Darius Vance to Shortlisted after 91.8 composite score.",
      created_at: new Date(now - 3 * 3600 * 1000).toISOString(),
    },
    {
      id: "66666666-6666-4666-8666-666666666602",
      employer_id: DEMO_EMPLOYER_ID,
      actor_email: "rafiq.lead@acmecloud.dev",
      actor_role: "reviewer",
      action: "candidate.note_added",
      entity_type: "application",
      entity_id: "22222222-2222-4222-8222-222222222201",
      summary: "Added technical review note on Arif Hasan dossier.",
      created_at: new Date(now - 8 * 3600 * 1000).toISOString(),
    },
    {
      id: "66666666-6666-4666-8666-666666666603",
      employer_id: DEMO_EMPLOYER_ID,
      actor_email: DEMO_ACCOUNT_EMAIL,
      actor_role: "owner",
      action: "team.member_invited",
      entity_type: "employer_member",
      entity_id: "33333333-3333-4333-8333-333333333302",
      summary: "Invited maya.talent@acmecloud.dev with recruiter permissions.",
      created_at: new Date(now - 24 * 3600 * 1000).toISOString(),
    },
    {
      id: "66666666-6666-4666-8666-666666666604",
      employer_id: DEMO_EMPLOYER_ID,
      actor_email: DEMO_ACCOUNT_EMAIL,
      actor_role: "owner",
      action: "job.created",
      entity_type: "job",
      entity_id: DEMO_JOB_BACKEND_ID,
      summary: "Published Senior Backend & AI Engineer pipeline (70+ gate, 12m check).",
      created_at: new Date(now - 48 * 3600 * 1000).toISOString(),
    },
  ];

  return {
    employers,
    accounts,
    jobs,
    applications,
    assessments,
    notes,
    traces,
    auditLogs,
    teamMembers,
    billingRequests: [],
  };
}

export function getMemoryStore(): VeltrixMemoryStore {
  if (!globalThis.__veltrixMemoryStore) {
    globalThis.__veltrixMemoryStore = seedMemoryStore();
  }
  return globalThis.__veltrixMemoryStore;
}

export function resetMemoryStore(): VeltrixMemoryStore {
  globalThis.__veltrixMemoryStore = seedMemoryStore();
  return globalThis.__veltrixMemoryStore;
}

export function toLeaderboardCandidate(
  app: StoredApplication,
  assess: StoredAssessment | undefined
): LeaderboardCandidate {
  const qMap = new Map((assess?.questions ?? []).map((q) => [q.id, q.question]));
  const aMap = new Map(
    (assess?.answers ?? []).map((a) => [a.question_id, a.answer])
  );
  const evals = (assess?.question_evaluations ?? []).map((ev) => ({
    question_id: ev.question_id,
    question: qMap.get(ev.question_id) || `Question ${ev.question_id}`,
    answer: aMap.get(ev.question_id) || "",
    score: ev.score,
    critique: ev.critique,
  }));

  return {
    id: app.id,
    candidate_name: app.candidate_name,
    candidate_email: app.candidate_email,
    linkedin_github_url: app.linkedin_github_url,
    years_of_experience: app.years_of_experience,
    strongest_project: app.strongest_project,
    education: app.education,
    extracted_skills: app.extracted_skills,
    semantic_similarity: app.semantic_similarity,
    rubric_score: app.rubric_score,
    match_score: app.match_score,
    technical_score: app.technical_score,
    final_score: app.final_score,
    matched_strengths: app.matched_strengths,
    missing_gaps: app.missing_gaps,
    ai_reasoning_summary: app.ai_reasoning_summary,
    ai_latency_ms: app.ai_latency_ms,
    stage: app.stage,
    has_resume_pdf: Boolean(app.resume_storage_path),
    assessment_status: assess?.status ?? null,
    tab_switches: assess?.tab_switches ?? 0,
    paste_burst_count: assess?.paste_burst_count ?? 0,
    overtime_flagged: assess?.overtime_flagged ?? false,
    time_taken_seconds: assess?.time_taken_seconds ?? null,
    grading_feedback: assess?.grading_feedback ?? null,
    question_evaluations: evals,
    created_at: app.created_at,
  };
}
