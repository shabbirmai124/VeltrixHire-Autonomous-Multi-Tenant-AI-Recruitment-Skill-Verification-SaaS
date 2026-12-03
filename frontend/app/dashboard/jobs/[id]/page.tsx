"use client";

import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  CheckSquare,
  Columns3,
  Copy,
  Download,
  ExternalLink,
  Kanban,
  ListOrdered,
  Search,
  SlidersHorizontal,
  Square,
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
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { useToast } from "@/components/ui/ToastProvider";
import { WorkspaceAuthNotice } from "@/components/ui/WorkspaceAuthNotice";
import { ApiError, apiRequest, downloadAuthenticatedCsv } from "@/lib/api";
import type {
  ApplicationStage,
  EmployerJob,
  LeaderboardCandidate,
  LeaderboardData,
  SemanticSearchMatch,
  SignedUrlResponse,
} from "@/lib/types";
import { sanitizeExternalUrl } from "@/lib/url";

const STAGE_TABS: Array<"All" | ApplicationStage> = [
  "All",
  "Applied",
  "Testing",
  "Completed",
  "Shortlisted",
  "Rejected",
];

function EmployerJobLeaderboardContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const jobId = params.id;
  const { pushToast } = useToast();

  const [board, setBoard] = useState<LeaderboardData | null>(null);
  const [jobConfig, setJobConfig] = useState<EmployerJob | null>(null);
  const [editingJobOpen, setEditingJobOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [stageTab, setStageTab] = useState<"All" | ApplicationStage>("All");
  const [selectedCandidate, setSelectedCandidate] =
    useState<LeaderboardCandidate | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [semanticMatches, setSemanticMatches] = useState<
    Record<string, number> | null
  >(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<LeaderboardData>(`/api/v1/jobs/${jobId}/leaderboard`, {
        auth: true,
      }),
      apiRequest<EmployerJob[]>("/api/v1/jobs", { auth: true }).catch(() => []),
    ])
      .then(([data, jobs]) => {
        if (!active) return;
        setBoard(data);
        const match = jobs.find((j) => j.id === jobId) ?? null;
        setJobConfig(match);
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
        pushToast("Invalid resume download link returned.", "error");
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

  async function handleBulkStage(stage: ApplicationStage) {
    if (selectedIds.length === 0) return;
    setBulkUpdating(true);
    try {
      const res = await apiRequest<{
        updated_count: number;
        stage: ApplicationStage;
      }>("/api/v1/applications/bulk-stage", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          application_ids: selectedIds,
          stage,
        }),
      });
      setBoard((prev) =>
        prev
          ? {
              ...prev,
              candidates: prev.candidates.map((c) =>
                selectedIds.includes(c.id) ? { ...c, stage: res.stage } : c
              ),
            }
          : prev
      );
      setSelectedIds([]);
      pushToast(
        `Moved ${res.updated_count} candidate(s) to ${res.stage}.`,
        "success"
      );
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Bulk stage update failed.",
        "error"
      );
    } finally {
      setBulkUpdating(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  const displayedCandidates = useMemo(() => {
    if (!board) return [];
    const list =
      stageTab === "All"
        ? board.candidates
        : board.candidates.filter((c) => c.stage === stageTab);

    return [...list].sort((a, b) => {
      if (semanticMatches) {
        return (semanticMatches[b.id] ?? 0) - (semanticMatches[a.id] ?? 0);
      }
      return b.final_score - a.final_score;
    });
  }, [board, semanticMatches, stageTab]);

  const comparedCandidates = useMemo(() => {
    if (!board) return [];
    return board.candidates
      .filter((c) => selectedIds.includes(c.id))
      .slice(0, 3);
  }, [board, selectedIds]);

  function toggleSelectAll() {
    if (selectedIds.length === displayedCandidates.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(displayedCandidates.map((c) => c.id));
    }
  }

  return (
    <div className="space-y-6">
      {loading ? (
        <LeaderboardSkeleton />
      ) : error || !board ? (
        <WorkspaceAuthNotice message={error ?? "Leaderboard unavailable."} />
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
            <div>
              <p className="text-xs font-medium text-brand">
                {board.company_name}
                {jobConfig
                  ? ` · ${jobConfig.pass_threshold ?? 70}+ CV gate · ${
                      jobConfig.assessment_minutes ?? 12
                    }m timed`
                  : ""}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                {board.job_title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {jobConfig && (
                <button
                  type="button"
                  onClick={() => setEditingJobOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Configure role
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => void handleCopyApplyLink()}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy link
              </button>
              <Link
                href={`/jobs/${jobId}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover whitespace-nowrap"
              >
                Public page
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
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
              <p className="text-xs text-ink-muted">
                Passed {jobConfig?.pass_threshold ?? 70}+ CV gate
              </p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-brand">
                {board.summary.passed_cv_gate}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Completed verification</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-700">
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

          {/* Semantic Search + View Switcher + Stage Filters */}
          {board.candidates.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <form
                  onSubmit={(e) => void handleSemanticSearch(e)}
                  className="flex min-w-[260px] flex-1 flex-wrap items-center gap-2 rounded-lg border border-hairline bg-surface p-2.5"
                >
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Semantic search (e.g., distributed systems, Redis idempotency, pgvector)..."
                      className="w-full rounded-md border border-hairline bg-surface-subtle/70 py-1.5 pl-9 pr-3 text-xs text-ink placeholder-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searching}
                    className="rounded-md bg-brand px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60 whitespace-nowrap"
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

              {viewMode === "table" && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {STAGE_TABS.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setStageTab(st);
                          setSelectedIds([]);
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          stageTab === st
                            ? "bg-brand text-white"
                            : "border border-hairline bg-surface text-ink-secondary hover:text-ink"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  {selectedIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-medium text-ink">
                        {selectedIds.length} selected
                      </span>
                      {selectedIds.length >= 2 && selectedIds.length <= 3 && (
                        <button
                          type="button"
                          onClick={() => setCompareOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-brand bg-brand-tint px-2.5 py-1 text-xs font-medium text-brand hover:bg-brand hover:text-white"
                        >
                          <Columns3 className="h-3.5 w-3.5" />
                          Compare ({selectedIds.length})
                        </button>
                      )}
                      {(["Shortlisted", "Completed", "Testing", "Rejected"] as ApplicationStage[]).map(
                        (target) => (
                          <button
                            key={target}
                            type="button"
                            disabled={bulkUpdating}
                            onClick={() => void handleBulkStage(target)}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                              target === "Shortlisted"
                                ? "bg-emerald-700 text-white hover:bg-emerald-800"
                                : target === "Rejected"
                                ? "border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                                : "border border-hairline bg-surface text-ink-secondary hover:bg-surface-subtle"
                            }`}
                          >
                            Move to {target}
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {board.candidates.length === 0 ? (
            <div className="rounded-lg border border-dashed border-hairline-strong bg-surface p-12 text-center">
              <Users className="mx-auto h-8 w-8 text-ink-muted" />
              <h2 className="mt-4 font-display text-lg font-semibold text-ink">
                Share your job link to receive verified candidates
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
                Uploaded resumes are parsed, ranked semantically, and gated into a{" "}
                {jobConfig?.assessment_minutes ?? 12}-minute technical verification.
              </p>
              <button
                type="button"
                onClick={() => void handleCopyApplyLink()}
                className="mt-6 inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
              >
                <Copy className="h-4 w-4" />
                Copy public apply link
              </button>
            </div>
          ) : viewMode === "kanban" ? (
            <KanbanBoard
              candidates={board.candidates}
              onSelectCandidate={setSelectedCandidate}
              onStageChange={handleStageChange}
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-hairline bg-surface-subtle/70 text-xs font-medium text-ink-muted">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          aria-label="Select all candidates"
                          className="text-ink-muted hover:text-ink"
                        >
                          {displayedCandidates.length > 0 &&
                          selectedIds.length === displayedCandidates.length ? (
                            <CheckSquare className="h-4 w-4 text-brand" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      </th>
                      <th className="px-4 py-3">Candidate</th>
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
                    {displayedCandidates.length === 0 ? (
                      <tr>
                        <td
                          colSpan={semanticMatches ? 8 : 7}
                          className="px-5 py-8 text-center text-xs text-ink-muted"
                        >
                          No candidates in the {stageTab} stage.
                        </td>
                      </tr>
                    ) : (
                      displayedCandidates.map((cand) => {
                        const isSelected = selectedIds.includes(cand.id);
                        return (
                          <tr
                            key={cand.id}
                            onClick={() => setSelectedCandidate(cand)}
                            className={`cursor-pointer transition-colors hover:bg-surface-subtle/60 ${
                              isSelected ? "bg-brand-tint/40" : ""
                            }`}
                          >
                            <td
                              className="px-4 py-3.5"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelect(cand.id);
                              }}
                            >
                              {isSelected ? (
                                <CheckSquare className="h-4 w-4 text-brand" />
                              ) : (
                                <Square className="h-4 w-4 text-ink-muted" />
                              )}
                            </td>
                            <td className="px-4 py-3.5">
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
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Side-by-Side Comparison Drawer */}
          <SlideOverDrawer
            open={compareOpen}
            onClose={() => setCompareOpen(false)}
            title="Side-by-Side Candidate Comparison"
            subtitle={`${board.job_title} · Comparing ${comparedCandidates.length} shortlisted profiles`}
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {comparedCandidates.map((cand) => (
                <div
                  key={cand.id}
                  className="flex flex-col justify-between space-y-4 rounded-lg border border-hairline bg-surface p-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-semibold text-ink">
                          {cand.candidate_name}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {cand.years_of_experience} yrs exp
                        </p>
                      </div>
                      <StageBadge stage={cand.stage} />
                    </div>

                    <dl className="space-y-1.5 border-y border-hairline py-3 text-xs">
                      <div className="flex items-center justify-between">
                        <dt className="text-ink-muted">Composite</dt>
                        <dd>
                          <ScoreBadge score={cand.final_score} />
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-ink-muted">Resume (40%)</dt>
                        <dd className="font-mono tabular-nums font-medium text-ink">
                          {cand.match_score.toFixed(1)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-ink-muted">Technical (60%)</dt>
                        <dd className="font-mono tabular-nums font-medium text-ink">
                          {cand.assessment_status === "graded"
                            ? cand.technical_score.toFixed(1)
                            : "—"}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-ink-muted">Semantic match</dt>
                        <dd className="font-mono tabular-nums text-brand">
                          {cand.semantic_similarity.toFixed(1)}%
                        </dd>
                      </div>
                    </dl>

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        Integrity
                      </p>
                      <div className="mt-1">
                        <IntegrityBadge
                          tabSwitches={cand.tab_switches}
                          pasteBursts={cand.paste_burst_count}
                          overtimeFlagged={cand.overtime_flagged}
                        />
                      </div>
                    </div>

                    {cand.strongest_project && (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                          Strongest project
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                          {cand.strongest_project}
                        </p>
                      </div>
                    )}

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                        Strengths
                      </p>
                      <ul className="mt-1 space-y-1 text-xs text-ink-secondary">
                        {cand.matched_strengths.slice(0, 3).map((s) => (
                          <li key={s}>· {s}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                        Gaps
                      </p>
                      <ul className="mt-1 space-y-1 text-xs text-ink-secondary">
                        {cand.missing_gaps.slice(0, 2).map((g) => (
                          <li key={g}>· {g}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="flex gap-2 border-t border-hairline pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setCompareOpen(false);
                        setSelectedCandidate(cand);
                      }}
                      className="flex-1 rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                    >
                      Full dossier
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStageChange(cand.id, "Shortlisted")}
                      className="flex-1 rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      Shortlist
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </SlideOverDrawer>

          <CandidateDrawer
            candidate={selectedCandidate}
            jobTitle={board.job_title}
            onClose={() => setSelectedCandidate(null)}
            onDownloadResume={handleDownloadResume}
            onStageChange={handleStageChange}
          />

          <JobEditDrawer
            job={editingJobOpen ? jobConfig : null}
            onClose={() => setEditingJobOpen(false)}
            onUpdated={(updated) => {
              setJobConfig(updated);
              setBoard((prev) =>
                prev ? { ...prev, job_title: updated.title } : prev
              );
            }}
            onDeleted={() => {
              router.push("/dashboard");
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
