export type ApplicationStage =
  | "Applied"
  | "Testing"
  | "Completed"
  | "Shortlisted"
  | "Rejected";

export interface JobPolishResult {
  polished_description: string;
  suggested_skills: string[];
  ai_latency_ms: number;
}

export interface EmployerJob {
  id: string;
  employer_id: string;
  company_name: string;
  title: string;
  department: string;
  experience_level: string;
  location: string;
  salary_range: string | null;
  employment_type: string;
  calendly_url: string | null;
  description: string;
  required_skills: string[];
  pass_threshold?: number;
  assessment_minutes?: number;
  is_active: boolean;
  applicant_count: number;
  qualified_count: number;
  created_at: string;
}

export interface PublicJob {
  id: string;
  company_name: string;
  title: string;
  department: string;
  experience_level: string;
  location: string;
  salary_range: string | null;
  employment_type: string;
  description: string;
  required_skills: string[];
  pass_threshold?: number;
  assessment_minutes?: number;
  is_active: boolean;
  created_at: string;
}

export interface ApplicationApplyResult {
  application_id: string;
  job_id: string;
  candidate_name: string;
  stage: ApplicationStage;
  match_score: number;
  semantic_similarity: number;
  rubric_score: number;
  matched_strengths: string[];
  missing_gaps: string[];
  qualified_for_assessment: boolean;
  assessment_url: string | null;
  ai_latency_ms: number;
}

export interface QuestionEvaluation {
  question_id: number;
  question: string;
  answer: string;
  score: number;
  critique: string;
}

export interface LeaderboardCandidate {
  id: string;
  candidate_name: string;
  candidate_email: string;
  linkedin_github_url: string | null;
  years_of_experience: number;
  strongest_project: string | null;
  education: string | null;
  extracted_skills: string[];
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
  has_resume_pdf: boolean;
  assessment_status: string | null;
  tab_switches: number;
  paste_burst_count: number;
  overtime_flagged: boolean;
  time_taken_seconds: number | null;
  grading_feedback: string | null;
  question_evaluations: QuestionEvaluation[];
  created_at: string;
}

export interface TalentPoolCandidate extends LeaderboardCandidate {
  job_id: string;
  job_title: string;
  department: string;
}

export interface LeaderboardSummary {
  total_applied: number;
  passed_cv_gate: number;
  completed_verification: number;
  shortlisted_count: number;
  avg_final_score: number;
}

export interface LeaderboardData {
  job_id: string;
  job_title: string;
  company_name: string;
  summary: LeaderboardSummary;
  candidates: LeaderboardCandidate[];
}

export interface SanitizedQuestion {
  id: number;
  question: string;
}

export interface AssessmentLobbyData {
  application_id: string;
  candidate_name: string;
  job_title: string;
  company_name: string;
  status: string;
  time_limit_seconds: number;
  remaining_seconds: number;
  assessment_started_at: string | null;
  tab_switches: number;
  paste_burst_count: number;
  questions: SanitizedQuestion[];
  technical_score: number | null;
  final_score: number | null;
  sandbox_language?: string | null;
  sandbox_code?: string | null;
  sandbox_output?: string | null;
}

export interface AssessmentStartData {
  application_id: string;
  status: string;
  assessment_started_at: string;
  time_limit_seconds: number;
  remaining_seconds: number;
  questions: SanitizedQuestion[];
}

export interface AssessmentSubmitResult {
  application_id: string;
  status: string;
  technical_score: number;
  final_score: number;
  overtime_flagged: boolean;
  time_taken_seconds: number;
  tab_switches: number;
  paste_burst_count: number;
  ai_latency_ms: number;
  auto_booking_url: string | null;
}

export interface CodeExecutionResult {
  language: string;
  execution_mode: string;
  syntax_valid: boolean;
  stdout: string;
  stderr: string;
  exit_code: number;
  defined_symbols: string[];
}

export interface SemanticSearchMatch {
  application_id: string;
  candidate_name: string;
  candidate_email: string;
  stage: ApplicationStage;
  query_similarity: number;
  match_score: number;
  technical_score: number;
  final_score: number;
}

export interface TeamMember {
  id: string;
  employer_id: string;
  email: string;
  role: "owner" | "recruiter" | "reviewer";
  status: string;
  created_at: string;
}

export interface WorkspaceSettings {
  id: string;
  company_name: string;
  email: string;
  role: string;
  plan_tier: string;
  calendly_url: string | null;
}

export interface ApplicationNote {
  id: string;
  application_id: string;
  author_email: string;
  note: string;
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  employer_id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface AITraceItem {
  id: string;
  operation: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  latency_ms: number;
  status: string;
  created_at: string;
}

export interface ScoreBucket {
  label: string;
  count: number;
}

export interface JobAnalyticsBreakdown {
  job_id: string;
  title: string;
  department: string;
  is_active: boolean;
  total_applicants: number;
  passed_cv_gate: number;
  completed_assessments: number;
  shortlisted_count: number;
  avg_final_score: number;
}

export interface AnalyticsOverview {
  total_jobs: number;
  active_jobs: number;
  total_applicants: number;
  passed_cv_gate: number;
  completed_assessments: number;
  shortlisted_count: number;
  avg_match_score: number;
  avg_technical_score: number;
  avg_final_score: number;
  avg_ai_latency_ms: number;
  total_ai_tokens: number;
  total_estimated_cost_usd: number;
  clean_sessions_count?: number;
  flagged_sessions_count?: number;
  job_breakdown?: JobAnalyticsBreakdown[];
  score_distribution: ScoreBucket[];
  recent_traces: AITraceItem[];
  langfuse_enabled: boolean;
  e2b_enabled: boolean;
  observability_note: string | null;
}

export interface BillingStatus {
  company_name: string;
  plan_tier: string;
  active_jobs_count: number;
  max_active_jobs: number | null;
  screenings_used: number;
  max_screenings: number | null;
  stripe_payment_link: string | null;
  global_price_usd: number;
  local_price_bdt: number;
}

export interface UpgradeRequestResult {
  id: string;
  payment_method: string;
  status: string;
  message: string;
  created_at: string;
}

export interface SignedUrlResponse {
  signed_url: string;
  expires_in_seconds: number;
}

export interface DemoWorkspace {
  company_name: string;
  plan_tier: string;
  read_only: boolean;
  jobs: EmployerJob[];
  leaderboards: Record<string, LeaderboardData>;
  notes?: Record<string, ApplicationNote[]>;
}
