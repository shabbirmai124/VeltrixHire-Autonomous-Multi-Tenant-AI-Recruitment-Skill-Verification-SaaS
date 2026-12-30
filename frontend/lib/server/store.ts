import crypto from "node:crypto";
import { buildDemoWorkspace, DEMO_EMPLOYER_ID } from "@/lib/server/demo-data";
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

export const DEMO_ACCOUNT_EMAIL = "demo@acmecloud.dev";
export const DEMO_ACCOUNT_PASSWORD =
  process.env.DEMO_ACCOUNT_PASSWORD?.trim() ||
  crypto.randomBytes(16).toString("hex");

export interface LocalEmployerAccount {
  id: string;
  employer_id: string;
  email: string;
  company_name: string;
  role: "owner" | "recruiter" | "reviewer";
  password_salt: string;
  password_hash: string;
  created_at: string;
}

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

export interface VeltrixMemoryStore {
  employers: Map<string, StoredEmployer>;
  accounts: Map<string, LocalEmployerAccount>;
  jobs: Map<string, StoredJob>;
  applications: Map<string, StoredApplication>;
  assessments: Map<string, StoredAssessment>;
  notes: Map<string, ApplicationNote[]>;
  traces: Array<AITraceItem & { employer_id?: string }>;
  teamMembers: Map<string, TeamMember[]>;
  billingRequests: Array<UpgradeRequestResult & {
    employer_id: string;
    contact_phone: string;
    transaction_reference: string | null;
    notes: string | null;
  }>;
  auditLogs: AuditLogItem[];
}

declare global {
  var __veltrixMemoryStore: VeltrixMemoryStore | undefined;
}

function hashDemoPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function seedPendingQuestions(jobTitle: string): TechnicalQuestionInternal[] {
  return [
    {
      id: 1,
      question: `In a high-throughput ${jobTitle} service, how do you enforce backpressure and bounded queues without dropping critical state?`,
      expected_concepts: [
        "bounded queue",
        "429 Retry-After",
        "circuit breaker",
        "durability",
      ],
    },
    {
      id: 2,
      question:
        "How do you design idempotency keys and database constraints so concurrent client retries never trigger duplicate side effects?",
      expected_concepts: [
        "idempotency key",
        "unique index",
        "transaction",
        "retry",
      ],
    },
    {
      id: 3,
      question:
        "Describe how WAL durability, vector HNSW tuning, and defense-in-depth multi-tenant isolation fit together in production.",
      expected_concepts: ["WAL", "pgvector", "HNSW", "RLS"],
    },
  ];
}

function seedMemoryStore(): VeltrixMemoryStore {
  const demo = buildDemoWorkspace();
  const employers = new Map<string, StoredEmployer>();
  const accounts = new Map<string, LocalEmployerAccount>();
  const jobs = new Map<string, StoredJob>();
  const applications = new Map<string, StoredApplication>();
  const assessments = new Map<string, StoredAssessment>();
  const notes = new Map<string, ApplicationNote[]>();
  const teamMembers = new Map<string, TeamMember[]>();
  const auditLogs: AuditLogItem[] = [];

  const demoCreds = hashDemoPassword(DEMO_ACCOUNT_PASSWORD);
  accounts.set(DEMO_ACCOUNT_EMAIL, {
    id: DEMO_EMPLOYER_ID,
    employer_id: DEMO_EMPLOYER_ID,
    email: DEMO_ACCOUNT_EMAIL,
    company_name: demo.company_name,
    role: "owner",
    password_salt: demoCreds.salt,
    password_hash: demoCreds.hash,
    created_at: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
  });

  const totalSeededApplicants = demo.jobs.reduce(
    (acc, j) => acc + j.applicant_count,
    0
  );

  for (const job of demo.jobs) {
    employers.set(job.employer_id, {
      id: job.employer_id,
      company_name: job.company_name,
      email: DEMO_ACCOUNT_EMAIL,
      plan_tier: "pro_monthly",
      max_screenings: 9999,
      screenings_used: totalSeededApplicants,
      calendly_url: "https://calendly.com/acme-cloud/engineering-final",
    });

    const embedInput = `${job.title} (${job.experience_level})\nSkills: ${job.required_skills.join(
      ", "
    )}\n${job.description}`;
    jobs.set(job.id, {
      ...job,
      pass_threshold: job.pass_threshold ?? 70,
      assessment_minutes: job.assessment_minutes ?? 12,
      job_embedding: deterministicEmbedding(embedInput),
    });

    const board = demo.leaderboards[job.id];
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

        const limitSecs = (job.assessment_minutes ?? 12) * 60;
        if (c.assessment_status === "pending") {
          assessments.set(c.id, {
            application_id: c.id,
            questions: seedPendingQuestions(job.title),
            answers: [],
            question_evaluations: [],
            sandbox_language: "python",
            sandbox_code: null,
            sandbox_output: null,
            assessment_started_at: null,
            submitted_at: null,
            time_limit_seconds: limitSecs,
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
            time_limit_seconds: limitSecs,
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

  auditLogs.push(
    {
      id: "44444444-4444-4444-8444-444444444401",
      employer_id: DEMO_EMPLOYER_ID,
      actor_email: DEMO_ACCOUNT_EMAIL,
      actor_role: "owner",
      action: "job.created",
      entity_type: "job",
      entity_id: demo.jobs[0]?.id ?? null,
      summary: "Published Senior Backend & AI Engineer role pipeline",
      created_at: new Date(Date.now() - 47 * 3600 * 1000).toISOString(),
    },
    {
      id: "44444444-4444-4444-8444-444444444402",
      employer_id: DEMO_EMPLOYER_ID,
      actor_email: DEMO_ACCOUNT_EMAIL,
      actor_role: "owner",
      action: "candidate.stage_changed",
      entity_type: "application",
      entity_id: "22222222-2222-4222-8222-222222222201",
      summary: "Shortlisted Arif Hasan after 94.0 composite score verification",
      created_at: new Date(Date.now() - 20 * 3600 * 1000).toISOString(),
    },
    {
      id: "44444444-4444-4444-8444-444444444403",
      employer_id: DEMO_EMPLOYER_ID,
      actor_email: DEMO_ACCOUNT_EMAIL,
      actor_role: "owner",
      action: "workspace.settings_updated",
      entity_type: "workspace",
      entity_id: DEMO_EMPLOYER_ID,
      summary: "Configured auto-booking calendar link for scores >= 80",
      created_at: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
    }
  );

  return {
    employers,
    accounts,
    jobs,
    applications,
    assessments,
    notes,
    traces: [],
    teamMembers,
    billingRequests: [],
    auditLogs,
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
