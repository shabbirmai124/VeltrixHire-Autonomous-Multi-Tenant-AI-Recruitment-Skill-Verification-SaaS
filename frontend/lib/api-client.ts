import { ApiError, apiRequest, downloadAuthenticatedCsv } from "@/lib/api";
import type {
  AnalyticsOverview,
  ApplicationApplyResult,
  AssessmentLobbyData,
  AssessmentStartData,
  AssessmentSubmitResult,
  BillingStatus,
  CodeExecutionResult,
  DemoWorkspace,
  EmployerJob,
  JobPolishResult,
  LeaderboardData,
  PublicJob,
} from "@/lib/types";

export { ApiError, apiRequest, downloadAuthenticatedCsv };

export const apiClient = {
  demo: {
    getWorkspace: () => apiRequest<DemoWorkspace>("/api/v1/demo/workspace"),
  },
  publicJobs: {
    list: (q?: string, location?: string) => {
      const params = new URLSearchParams();
      if (q?.trim()) params.set("q", q.trim());
      if (location?.trim()) params.set("location", location.trim());
      const suffix = params.toString() ? `?${params.toString()}` : "";
      return apiRequest<PublicJob[]>(`/api/v1/public/jobs${suffix}`);
    },
    get: (jobId: string) =>
      apiRequest<PublicJob>(`/api/v1/public/jobs/${jobId}`),
    apply: (jobId: string, formData: FormData) =>
      apiRequest<ApplicationApplyResult>(`/api/v1/jobs/${jobId}/apply`, {
        method: "POST",
        body: formData,
      }),
  },
  jobs: {
    list: () => apiRequest<EmployerJob[]>("/api/v1/jobs", { auth: true }),
    polish: (payload: {
      title: string;
      experience_level: string;
      required_skills: string[];
      rough_bullets: string;
    }) =>
      apiRequest<JobPolishResult>("/api/v1/jobs/polish", {
        method: "POST",
        auth: true,
        body: JSON.stringify(payload),
      }),
    create: (payload: Record<string, unknown>) =>
      apiRequest<EmployerJob>("/api/v1/jobs", {
        method: "POST",
        auth: true,
        body: JSON.stringify(payload),
      }),
    leaderboard: (jobId: string) =>
      apiRequest<LeaderboardData>(`/api/v1/jobs/${jobId}/leaderboard`, {
        auth: true,
      }),
  },
  assessments: {
    get: (applicationId: string) =>
      apiRequest<AssessmentLobbyData>(`/api/v1/assessments/${applicationId}`),
    start: (applicationId: string) =>
      apiRequest<AssessmentStartData>(
        `/api/v1/assessments/${applicationId}/start`,
        { method: "POST" }
      ),
    runCode: (
      applicationId: string,
      payload: { language: "python" | "typescript"; code: string }
    ) =>
      apiRequest<CodeExecutionResult>(
        `/api/v1/assessments/${applicationId}/run-code`,
        { method: "POST", body: JSON.stringify(payload) }
      ),
    submit: (applicationId: string, payload: Record<string, unknown>) =>
      apiRequest<AssessmentSubmitResult>(
        `/api/v1/assessments/${applicationId}/submit`,
        { method: "POST", body: JSON.stringify(payload) }
      ),
  },
  analytics: {
    overview: () =>
      apiRequest<AnalyticsOverview>("/api/v1/analytics/overview", {
        auth: true,
      }),
  },
  billing: {
    status: () =>
      apiRequest<BillingStatus>("/api/v1/billing/status", { auth: true }),
  },
};
