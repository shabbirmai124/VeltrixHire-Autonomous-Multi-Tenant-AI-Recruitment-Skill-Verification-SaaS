import { buildDemoWorkspace } from "@/lib/server/demo-data";
import type { TechnicalQuestionInternal } from "@/lib/server/ai";
import { deterministicEmbedding } from "@/lib/server/vector";
import type {
  AITraceItem,
  ApplicationNote,
  ApplicationStage,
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

export interface VeltrixMemoryStore {
  employers: Map<string, StoredEmployer>;
  jobs: Map<string, StoredJob>;
  applications: Map<string, StoredApplication>;
  assessments: Map<string, StoredAssessment>;
  notes: Map<string, ApplicationNote[]>;
  traces: AITraceItem[];
  teamMembers: Map<string, TeamMember[]>;
  billingRequests: UpgradeRequestResult[];
}

declare global {
  var __veltrixMemoryStore: VeltrixMemoryStore | undefined;
}

function seedMemoryStore(): VeltrixMemoryStore {
  const demo = buildDemoWorkspace();
  const employers = new Map<string, StoredEmployer>();
  const jobs = new Map<string, StoredJob>();
  const applications = new Map<string, StoredApplication>();
  const assessments = new Map<string, StoredAssessment>();
  const notes = new Map<string, ApplicationNote[]>();
  const teamMembers = new Map<string, TeamMember[]>();

  for (const job of demo.jobs) {
    employers.set(job.employer_id, {
      id: job.employer_id,
      company_name: job.company_name,
      email: "talent@acmecloud.dev",
      plan_tier: "pro_monthly",
      max_screenings: 9999,
      screenings_used: 10,
      calendly_url: "https://calendly.com/acme-cloud/engineering-final",
    });

    const embedInput = `${job.title} (${job.experience_level})\nSkills: ${job.required_skills.join(
      ", "
    )}\n${job.description}`;
    jobs.set(job.id, {
      ...job,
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

        if (c.assessment_status) {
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

  return {
    employers,
    jobs,
    applications,
    assessments,
    notes,
    traces: [],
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
