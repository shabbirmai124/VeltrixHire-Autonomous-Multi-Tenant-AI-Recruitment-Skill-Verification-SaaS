"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Copy,
  Download,
  ExternalLink,
  Kanban,
  ListOrdered,
  Search,
  Users,
  X,
} from "lucide-react";
import { CandidateDrawer } from "@/components/CandidateDrawer";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  IntegrityBadge,
  ScoreBadge,
  StageBadge,
} from "@/components/ui/ScoreBadge";
import { LeaderboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest, downloadAuthenticatedCsv } from "@/lib/api";
import type {
  ApplicationStage,
  LeaderboardCandidate,
  LeaderboardData,
  SemanticSearchMatch,
  SignedUrlResponse,
} from "@/lib/types";

function EmployerJobLeaderboardContent() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;
  const { pushToast } = useToast();

  const [board, setBoard] = useState<LeaderboardData | null>(null);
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
      pushToast("Enter at least 3 characters for semantic vector search.", "error");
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
      pushToast("Candidates re-ranked by semantic vector similarity.", "success");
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
      window.open(res.signed_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      pushToast(
        err instanceof ApiError
          ? err.detail
          : "Could not create signed download link.",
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
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Workspace
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void handleCopyApplyLink()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Apply Link
          </button>
          <Link
            href={`/jobs/${jobId}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            View Public Page
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {loading ? (
        <LeaderboardSkeleton />
      ) : error || !board ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
          {error ?? "Leaderboard unavailable."}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
                {board.company_name}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-white">
                {board.job_title} — Candidate Pipeline
              </h1>
            </div>

            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === "table"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                Ranked Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === "kanban"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Kanban className="h-3.5 w-3.5" />
                Kanban Pipeline
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Total Applied</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">
                {board.summary.total_applied}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Passed 70+ CV Gate</p>
              <p className="mt-1 font-mono text-2xl font-bold text-indigo-300">
                {board.summary.passed_cv_gate}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Completed Verification</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {board.summary.completed_verification}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Avg Composite Score</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">
                {board.summary.avg_final_score}
              </p>
            </div>
          </div>

          {/* Semantic Vector Search Bar */}
          {board.candidates.length > 0 && (
            <form
              onSubmit={(e) => void handleSemanticSearch(e)}
              className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/50 p-3"
            >
              <div className="relative flex-1 min-w-[240px]">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Semantic vector search (e.g., 'distributed systems, Redis idempotency, pgvector')..."
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {searching ? "Searching Vectors..." : "Semantic Rank"}
              </button>
              {semanticMatches && (
                <button
                  type="button"
                  onClick={() => {
                    setSemanticMatches(null);
                    setSearchQuery("");
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-2 text-xs text-slate-300 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </form>
          )}

          {board.candidates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center">
              <Users className="mx-auto h-9 w-9 text-slate-500" />
              <h2 className="mt-4 text-lg font-semibold text-white">
                Share your job link to receive AI-verified candidates
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
                Every uploaded PDF/DOCX resume is automatically extracted, scored with
                pgvector + Gemini, and gated into a 12-minute technical test.
              </p>
              <button
                type="button"
                onClick={() => void handleCopyApplyLink()}
                className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Copy className="h-4 w-4" />
                Copy Public Candidate Apply Link
              </button>
            </div>
          ) : viewMode === "kanban" ? (
            <KanbanBoard
              candidates={displayedCandidates}
              onSelectCandidate={setSelectedCandidate}
              onStageChange={handleStageChange}
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/40">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 bg-slate-950/60 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Candidate</th>
                      {semanticMatches && <th className="px-4 py-3">Query Sim</th>}
                      <th className="px-4 py-3">Final Score</th>
                      <th className="px-4 py-3">CV Match</th>
                      <th className="px-4 py-3">Live Test</th>
                      <th className="px-4 py-3">Integrity</th>
                      <th className="px-4 py-3">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {displayedCandidates.map((cand) => (
                      <tr
                        key={cand.id}
                        onClick={() => setSelectedCandidate(cand)}
                        className="cursor-pointer transition hover:bg-slate-800/40"
                      >
                        <td className="px-5 py-4">
                          <p className="font-semibold text-white">
                            {cand.candidate_name}
                          </p>
                          <p className="text-xs text-slate-400">
                            {cand.years_of_experience} yrs ·{" "}
                            {cand.extracted_skills.slice(0, 3).join(", ")}
                          </p>
                        </td>
                        {semanticMatches && (
                          <td className="px-4 py-4 font-mono text-xs text-indigo-300">
                            {(semanticMatches[cand.id] ?? 0).toFixed(1)}%
                          </td>
                        )}
                        <td className="px-4 py-4">
                          <ScoreBadge score={cand.final_score} />
                        </td>
                        <td className="px-4 py-4 font-mono text-xs text-slate-300">
                          {cand.match_score.toFixed(1)}
                        </td>
                        <td className="px-4 py-4 font-mono text-xs text-slate-300">
                          {cand.assessment_status === "graded"
                            ? cand.technical_score.toFixed(1)
                            : "—"}
                        </td>
                        <td className="px-4 py-4">
                          <IntegrityBadge
                            tabSwitches={cand.tab_switches}
                            pasteBursts={cand.paste_burst_count}
                            overtimeFlagged={cand.overtime_flagged}
                          />
                        </td>
                        <td className="px-4 py-4">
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
