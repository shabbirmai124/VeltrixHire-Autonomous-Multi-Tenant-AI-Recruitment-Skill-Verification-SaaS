"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckSquare,
  Search,
  Square,
  UsersRound,
} from "lucide-react";
import { CandidateDrawer } from "@/components/CandidateDrawer";
import {
  IntegrityBadge,
  ScoreBadge,
  StageBadge,
} from "@/components/ui/ScoreBadge";
import { LeaderboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { WorkspaceAuthNotice } from "@/components/ui/WorkspaceAuthNotice";
import { ApiError, apiRequest } from "@/lib/api";
import type {
  ApplicationStage,
  EmployerJob,
  SignedUrlResponse,
  TalentPoolCandidate,
} from "@/lib/types";

const STAGES: Array<"All" | ApplicationStage> = [
  "All",
  "Applied",
  "Testing",
  "Completed",
  "Shortlisted",
  "Rejected",
];

export default function TalentPoolPage() {
  const { pushToast } = useToast();
  const [candidates, setCandidates] = useState<TalentPoolCandidate[]>([]);
  const [jobs, setJobs] = useState<EmployerJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [jobFilter, setJobFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState<"All" | ApplicationStage>("All");
  const [minScore, setMinScore] = useState<string>("0");
  const [integrityFilter, setIntegrityFilter] = useState<
    "all" | "clean" | "flagged"
  >("all");

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [activeCandidate, setActiveCandidate] =
    useState<TalentPoolCandidate | null>(null);

  const fetchCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (jobFilter !== "all") params.set("job_id", jobFilter);
      if (stageFilter !== "All") params.set("stage", stageFilter);
      if (Number(minScore) > 0) params.set("min_score", minScore);
      if (integrityFilter !== "all") params.set("integrity", integrityFilter);

      const [pool, jobsList] = await Promise.all([
        apiRequest<TalentPoolCandidate[]>(
          `/api/v1/candidates?${params.toString()}`,
          { auth: true }
        ),
        apiRequest<EmployerJob[]>("/api/v1/jobs", { auth: true }),
      ]);
      setCandidates(pool);
      setJobs(jobsList);
      setSelectedIds([]);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : "Sign in as an employer to search your talent pool."
      );
    } finally {
      setLoading(false);
    }
  }, [integrityFilter, jobFilter, minScore, search, stageFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCandidates();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchCandidates]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    if (selectedIds.length === candidates.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(candidates.map((c) => c.id));
    }
  }

  async function handleBulkStage(stage: ApplicationStage) {
    if (selectedIds.length === 0) return;
    setBulkUpdating(true);
    try {
      const res = await apiRequest<{ updated_count: number; stage: ApplicationStage }>(
        "/api/v1/applications/bulk-stage",
        {
          method: "POST",
          auth: true,
          body: JSON.stringify({
            application_ids: selectedIds,
            stage,
          }),
        }
      );
      setCandidates((prev) =>
        prev.map((c) =>
          selectedIds.includes(c.id) ? { ...c, stage: res.stage } : c
        )
      );
      setSelectedIds([]);
      pushToast(
        `Updated ${res.updated_count} candidate(s) to ${res.stage}.`,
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
      setCandidates((prev) =>
        prev.map((c) => (c.id === candidateId ? { ...c, stage } : c))
      );
      setActiveCandidate((prev) =>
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

  async function handleDownloadResume(candidateId: string) {
    try {
      const res = await apiRequest<SignedUrlResponse>(
        `/api/v1/applications/${candidateId}/resume-url`,
        { auth: true }
      );
      const link = document.createElement("a");
      link.href = res.signed_url;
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Talent pool directory
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Filter verified engineering candidates across all roles by composite
            score, stage, skills, and proctoring integrity.
          </p>
        </div>
        <span className="font-mono tabular-nums text-xs text-ink-muted">
          {candidates.length} matching candidate(s)
        </span>
      </div>

      {/* Filters Toolbar */}
      <div className="space-y-3 rounded-lg border border-hairline bg-surface p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, skill, or project..."
              className="w-full rounded-md border border-hairline bg-surface-subtle/60 py-1.5 pl-9 pr-3 text-xs text-ink placeholder-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
            />
          </div>

          <select
            value={jobFilter}
            onChange={(e) => setJobFilter(e.target.value)}
            aria-label="Filter by role"
            className="rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
          >
            <option value="all">All roles ({jobs.length})</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={minScore}
              onChange={(e) => setMinScore(e.target.value)}
              aria-label="Minimum composite score"
              className="rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
            >
              <option value="0">Score: Any</option>
              <option value="60">Score &ge; 60</option>
              <option value="70">Score &ge; 70</option>
              <option value="80">Score &ge; 80</option>
              <option value="85">Score &ge; 85</option>
            </select>
            <select
              value={integrityFilter}
              onChange={(e) =>
                setIntegrityFilter(
                  e.target.value as "all" | "clean" | "flagged"
                )
              }
              aria-label="Integrity status filter"
              className="rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
            >
              <option value="all">Integrity: All</option>
              <option value="clean">Clean only</option>
              <option value="flagged">Flagged only</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
          <div className="flex flex-wrap gap-1.5">
            {STAGES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStageFilter(st)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  stageFilter === st
                    ? "bg-brand text-on-brand"
                    : "bg-surface-subtle text-ink-secondary hover:text-ink"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-medium text-ink">
                {selectedIds.length} selected:
              </span>
              {(["Shortlisted", "Completed", "Testing", "Rejected"] as ApplicationStage[]).map(
                (target) => (
                  <button
                    key={target}
                    type="button"
                    disabled={bulkUpdating}
                    onClick={() => void handleBulkStage(target)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                      target === "Shortlisted"
                        ? "bg-positive text-on-brand hover:bg-positive/85"
                        : target === "Rejected"
                        ? "border border-danger-line bg-danger-tint text-danger hover:bg-danger-tint"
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
      </div>

      {loading ? (
        <LeaderboardSkeleton />
      ) : error ? (
        <WorkspaceAuthNotice message={error} />
      ) : candidates.length === 0 ? (
        <div className="rounded-lg border border-dashed border-hairline-strong bg-surface p-12 text-center">
          <UsersRound className="mx-auto h-8 w-8 text-ink-muted" />
          <h2 className="mt-4 font-display text-lg font-semibold text-ink">
            No candidates match these filters
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Adjust your stage, score threshold, or role filter to view more
            applicants.
          </p>
        </div>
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
                      aria-label="Select all visible candidates"
                      className="text-ink-muted hover:text-ink"
                    >
                      {selectedIds.length === candidates.length ? (
                        <CheckSquare className="h-4 w-4 text-brand" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>
                  </th>
                  <th className="px-4 py-3">Candidate</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3 text-right">Final</th>
                  <th className="px-4 py-3 text-right">Resume</th>
                  <th className="px-4 py-3 text-right">Technical</th>
                  <th className="px-4 py-3">Integrity</th>
                  <th className="px-4 py-3">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {candidates.map((cand) => {
                  const isSelected = selectedIds.includes(cand.id);
                  return (
                    <tr
                      key={cand.id}
                      onClick={() => setActiveCandidate(cand)}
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
                      <td className="px-4 py-3.5 text-xs">
                        <Link
                          href={`/dashboard/jobs/${cand.job_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-ink-secondary hover:text-brand hover:underline"
                        >
                          {cand.job_title}
                        </Link>
                      </td>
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
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CandidateDrawer
        candidate={activeCandidate}
        jobTitle={activeCandidate?.job_title ?? ""}
        onClose={() => setActiveCandidate(null)}
        onDownloadResume={handleDownloadResume}
        onStageChange={handleStageChange}
      />
    </div>
  );
}
