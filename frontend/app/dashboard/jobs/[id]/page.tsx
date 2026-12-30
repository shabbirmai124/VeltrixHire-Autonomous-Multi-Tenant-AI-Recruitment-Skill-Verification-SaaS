"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Copy,
  Download,
  ExternalLink,
  Kanban,
  ListOrdered,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
import { CandidateDrawer } from "@/components/CandidateDrawer";
import { JobEditDrawer } from "@/components/JobEditDrawer";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  IntegrityBadge,
  ScoreBadge,
  StageBadge,
} from "@/components/ui/ScoreBadge";
import { LeaderboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest, downloadAuthenticatedCsv } from "@/lib/api";
import { sanitizeExternalUrl } from "@/lib/url";
import type {
  ApplicationStage,
  EmployerJob,
  LeaderboardCandidate,
  LeaderboardData,
  SemanticSearchMatch,
  SignedUrlResponse,
} from "@/lib/types";

function EmployerJobLeaderboardContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const jobId = params.id;
  const { pushToast } = useToast();

  const [board, setBoard] = useState<LeaderboardData | null>(null);
  const [editingJob, setEditingJob] = useState<EmployerJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [selectedCandidate, setSelectedCandidate] =
    useState<LeaderboardCandidate | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [semanticMatches, setSemanticMatches] = useState<
    Record<string, number> | null
  >(null);

  useEffect(() => {
    let active = true;
    apiRequest<LeaderboardData>(`/api/v1/jobs/${jobId}/leaderboard`, {
      auth: true,
    })
      .then((data) => {
        if (active) setBoard(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.detail
              : "Could not load job leaderboard."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [jobId]);

  async function handleCopyApplyLink() {
    const link = `${window.location.origin}/jobs/${jobId}`;
    await navigator.clipboard.writeText(link);
    pushToast("Public apply link copied to clipboard.", "success");
  }

  async function handleExportCsv() {
    try {
      await downloadAuthenticatedCsv(
        `/api/v1/jobs/${jobId}/export.csv`,
        `veltrixhire-${jobId.slice(0, 8)}-candidates.csv`
      );
      pushToast("Candidate leaderboard exported to CSV.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not export CSV.",
        "error"
      );
    }
  }

  async function handleSemanticSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (searchQuery.trim().length < 3) {
      pushToast(
        "Enter at least 3 characters for semantic vector search.",
        "error"
      );
      return;
    }
    setSearching(true);
    try {
      const results = await apiRequest<SemanticSearchMatch[]>(
        `/api/v1/jobs/${jobId}/semantic-search`,
        {
          method: "POST",
          auth: true,
          body: JSON.stringify({ query: searchQuery.trim(), limit: 25 }),
        }
      );
      const map: Record<string, number> = {};
      results.forEach((r) => {
        map[r.application_id] = r.query_similarity;
      });
      setSemanticMatches(map);
      pushToast("Candidates re-ranked by semantic similarity.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Semantic search failed.",
        "error"
      );
    } finally {
      setSearching(false);
    }
  }

  async function handleDownloadResume(candidateId: string) {
    try {
      const res = await apiRequest<SignedUrlResponse>(
        `/api/v1/applications/${candidateId}/resume-url`,
        { auth: true }
      );
      const safeUrl = sanitizeExternalUrl(res.signed_url);
      if (!safeUrl) {
        pushToast("Invalid or unsafe signed resume URL.", "error");
        return;
      }
      const link = document.createElement("a");
      link.href = safeUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      pushToast(
        err instanceof ApiError
          ? err.detail
          : "Could not create signed download link.",
        "error"
      );
    }
  }

  async function handleOpenEditDrawer() {
    try {
      const jobs = await apiRequest<EmployerJob[]>("/api/v1/jobs", {
        auth: true,
      });
      const matched = jobs.find((j) => j.id === jobId) ?? null;
      if (!matched) {
        pushToast("Could not locate job details to configure.", "error");
        return;
      }
      setEditingJob(matched);
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not load job settings.",
        "error"
      );
    }
  }

  async function handleStageChange(
    candidateId: string,
    stage: ApplicationStage
  ) {
    try {
      await apiRequest(`/api/v1/applications/${candidateId}/stage`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({ stage }),
      });
      setBoard((prev) =>
        prev
          ? {
              ...prev,
              candidates: prev.candidates.map((c) =>
                c.id === candidateId ? { ...c, stage } : c
              ),
            }
          : prev
      );
      setSelectedCandidate((prev) =>
        prev && prev.id === candidateId ? { ...prev, stage } : prev
      );
      pushToast(`Candidate moved to ${stage}.`, "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Failed to update stage.",
        "error"
      );
    }
  }

  const displayedCandidates = board
    ? [...board.candidates].sort((a, b) => {
        if (semanticMatches) {
          return (
            (semanticMatches[b.id] ?? 0) - (semanticMatches[a.id] ?? 0)
          );
        }
        return b.final_score - a.final_score;
      })
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to workspace
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleOpenEditDrawer()}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-subtle whitespace-nowrap"
          >
            <Settings className="h-3.5 w-3.5" />
            Configure role
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-subtle whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void handleCopyApplyLink()}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-subtle whitespace-nowrap"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy apply link
          </button>
          <Link
            href={`/jobs/${jobId}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-xs font-medium text-on-brand hover:bg-brand-hover whitespace-nowrap"
          >
            Public page
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {loading ? (
        <LeaderboardSkeleton />
      ) : error || !board ? (
        <div className="rounded-lg border border-danger-line bg-danger-tint p-6 text-sm text-danger">
          {error ?? "Leaderboard unavailable."}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
            <div>
              <p className="text-xs font-medium text-brand">
                {board.company_name}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">
                {board.job_title}
              </h1>
            </div>

            <div className="inline-flex rounded-md border border-hairline bg-surface-subtle p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === "table"
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Ranked table
              </button>
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === "kanban"
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <Kanban className="h-3.5 w-3.5" />
                Kanban pipeline
              </button>
            </div>
          </div>

          <div className="grid divide-y divide-hairline rounded-lg border border-hairline bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-xs text-ink-muted">Total applied</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
                {board.summary.total_applied}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Passed 70+ CV gate</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-brand">
                {board.summary.passed_cv_gate}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Completed verification</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-positive">
                {board.summary.completed_verification}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Average composite</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
                {board.summary.avg_final_score}
              </p>
            </div>
          </div>

          {/* Semantic Vector Search Bar */}
          {board.candidates.length > 0 && (
            <form
              onSubmit={(e) => void handleSemanticSearch(e)}
              className="flex flex-wrap items-center gap-2.5 rounded-lg border border-hairline bg-surface p-3"
            >
              <div className="relative flex-1 min-w-[240px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Semantic search (e.g., distributed systems, Redis idempotency, pgvector)..."
                  className="w-full rounded-md border border-hairline bg-canvas py-1.5 pl-9 pr-3 text-xs text-ink placeholder-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="rounded-md bg-brand px-3.5 py-2 text-xs font-medium text-on-brand hover:bg-brand-hover disabled:opacity-60 whitespace-nowrap"
              >
                {searching ? "Ranking..." : "Semantic rank"}
              </button>
              {semanticMatches && (
                <button
                  type="button"
                  onClick={() => {
                    setSemanticMatches(null);
                    setSearchQuery("");
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2.5 py-2 text-xs text-ink-secondary hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </form>
          )}

          {board.candidates.length === 0 ? (
            <div className="rounded-lg border border-dashed border-hairline-strong bg-surface p-12 text-center">
              <Users className="mx-auto h-8 w-8 text-ink-muted" />
              <h2 className="mt-4 font-display text-lg font-semibold text-ink">
                Share your job link to receive verified candidates
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
                Uploaded resumes are parsed, ranked semantically, and gated into a
                12-minute technical verification.
              </p>
              <button
                type="button"
                onClick={() => void handleCopyApplyLink()}
                className="mt-6 inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-xs font-medium text-on-brand hover:bg-brand-hover"
              >
                <Copy className="h-4 w-4" />
                Copy public apply link
              </button>
            </div>
          ) : viewMode === "kanban" ? (
            <KanbanBoard
              candidates={displayedCandidates}
              onSelectCandidate={setSelectedCandidate}
              onStageChange={handleStageChange}
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-hairline bg-canvas text-xs font-medium text-ink-muted">
                    <tr>
                      <th className="px-5 py-3">Candidate</th>
                      {semanticMatches && (
                        <th className="px-4 py-3 text-right">Similarity</th>
                      )}
                      <th className="px-4 py-3 text-right">Final</th>
                      <th className="px-4 py-3 text-right">Resume</th>
                      <th className="px-4 py-3 text-right">Technical</th>
                      <th className="px-4 py-3">Integrity</th>
                      <th className="px-4 py-3">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {displayedCandidates.map((cand) => (
                      <tr
                        key={cand.id}
                        onClick={() => setSelectedCandidate(cand)}
                        className="cursor-pointer transition-colors hover:bg-surface-subtle"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-ink">
                            {cand.candidate_name}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {cand.years_of_experience} yrs ·{" "}
                            {cand.extracted_skills.slice(0, 3).join(", ")}
                          </p>
                        </td>
                        {semanticMatches && (
                          <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs text-brand">
                            {(semanticMatches[cand.id] ?? 0).toFixed(1)}%
                          </td>
                        )}
                        <td className="px-4 py-3.5 text-right">
                          <ScoreBadge score={cand.final_score} />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs text-ink-secondary">
                          {cand.match_score.toFixed(1)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs text-ink-secondary">
                          {cand.assessment_status === "graded"
                            ? cand.technical_score.toFixed(1)
                            : "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          <IntegrityBadge
                            tabSwitches={cand.tab_switches}
                            pasteBursts={cand.paste_burst_count}
                            overtimeFlagged={cand.overtime_flagged}
                          />
                        </td>
                        <td className="px-4 py-3.5">
                          <StageBadge stage={cand.stage} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <CandidateDrawer
            candidate={selectedCandidate}
            jobTitle={board.job_title}
            onClose={() => setSelectedCandidate(null)}
            onDownloadResume={handleDownloadResume}
            onStageChange={handleStageChange}
          />

          <JobEditDrawer
            job={editingJob}
            onClose={() => setEditingJob(null)}
            onUpdated={(updated) => {
              setBoard((prev) =>
                prev ? { ...prev, job_title: updated.title } : prev
              );
              setEditingJob(null);
            }}
            onDeleted={() => {
              router.push("/dashboard");
              router.refresh();
            }}
          />
        </>
      )}
    </div>
  );
}

export default function EmployerJobLeaderboardPage() {
  return (
    <Suspense fallback={<LeaderboardSkeleton />}>
      <EmployerJobLeaderboardContent />
    </Suspense>
  );
}
