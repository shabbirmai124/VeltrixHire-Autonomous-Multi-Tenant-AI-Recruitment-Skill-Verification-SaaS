"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Download,
  Kanban,
  ListOrdered,
  Search,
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
import { apiRequest } from "@/lib/api";
import type {
  ApplicationStage,
  DemoWorkspace,
  LeaderboardCandidate,
} from "@/lib/types";
import { escapeCsvCell } from "@/lib/url";

const STAGE_FILTERS: Array<"All" | ApplicationStage> = [
  "All",
  "Applied",
  "Testing",
  "Completed",
  "Shortlisted",
  "Rejected",
];

export default function DemoWorkspacePage() {
  const { pushToast } = useToast();
  const [workspace, setWorkspace] = useState<DemoWorkspace | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
  const [stageFilter, setStageFilter] = useState<"All" | ApplicationStage>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCandidate, setSelectedCandidate] =
    useState<LeaderboardCandidate | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<DemoWorkspace>("/api/v1/demo/workspace")
      .then((data) => {
        if (!active) return;
        setWorkspace(data);
        if (data.jobs.length > 0) {
          setSelectedJobId(data.jobs[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load the interactive demo workspace."
        );
      });

    return () => {
      active = false;
    };
  }, []);

  const currentBoard =
    workspace && selectedJobId ? workspace.leaderboards[selectedJobId] : null;
  const totalCandidatesCount =
    workspace?.jobs.reduce((sum, job) => sum + job.applicant_count, 0) ?? 14;
  const pendingAssessmentId =
    currentBoard?.candidates.find((c) => c.assessment_status === "pending")
      ?.id ??
    Object.values(workspace?.leaderboards ?? {})
      .flatMap((board) => board.candidates)
      .find((c) => c.assessment_status === "pending")?.id ??
    "22222222-2222-4222-8222-222222222211";
  const activeRoleId = selectedJobId || workspace?.jobs[0]?.id || "";

  const filteredCandidates = useMemo(() => {
    if (!currentBoard) return [];
    const q = searchQuery.trim().toLowerCase();
    return currentBoard.candidates.filter((c) => {
      if (stageFilter !== "All" && c.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        c.candidate_name.toLowerCase().includes(q) ||
        c.candidate_email.toLowerCase().includes(q) ||
        c.extracted_skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [currentBoard, searchQuery, stageFilter]);

  function handleExportDemoCsv() {
    if (!currentBoard) return;
    const header = [
      "Candidate",
      "Email",
      "Stage",
      "Final Score",
      "CV Match",
      "Live Test",
      "Tab Switches",
    ]
      .map(escapeCsvCell)
      .join(",");
    const rows = filteredCandidates.map((c) =>
      [
        c.candidate_name,
        c.candidate_email,
        c.stage,
        c.final_score,
        c.match_score,
        c.technical_score,
        c.tab_switches,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv; charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "acme-cloud-demo-leaderboard.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    pushToast("Demo leaderboard exported as CSV.", "success");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="text-xs font-medium text-ink-muted">
            Interactive Workspace Preview · Read-only sample
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">
            {workspace?.company_name ?? "Acme Cloud Systems"}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Pre-loaded with {workspace?.jobs.length ?? 3} engineering roles and{" "}
            {totalCandidatesCount} screened applicants. Select any candidate row
            to inspect their AI dossier and reviewer notes or launch a live
            technical verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/assessment/${pendingAssessmentId}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap shrink-0"
          >
            Try live 12-min test
          </Link>
          {activeRoleId && (
            <Link
              href={`/jobs/${activeRoleId}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap shrink-0"
            >
              Apply to role
            </Link>
          )}
          <Link
            href="/signup"
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover whitespace-nowrap shrink-0"
          >
            Create workspace
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          {error}
        </div>
      ) : !workspace || !currentBoard ? (
        <LeaderboardSkeleton />
      ) : (
        <>
          {/* Role Switcher & View Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {workspace.jobs.map((job) => {
                const active = job.id === selectedJobId;
                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => {
                      setSelectedJobId(job.id);
                      setStageFilter("All");
                      setSearchQuery("");
                    }}
                    className={`rounded-md border px-3.5 py-2 text-left transition-colors ${
                      active
                        ? "border-brand bg-brand-tint/60 text-ink"
                        : "border-hairline bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                    }`}
                  >
                    <p className="text-sm font-semibold">{job.title}</p>
                    <p className="mt-0.5 font-mono tabular-nums text-xs text-ink-muted">
                      {job.location} · {job.applicant_count} applicants
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportDemoCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <div className="inline-flex rounded-md border border-hairline bg-surface-subtle p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === "table"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                  Table
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("kanban")}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === "kanban"
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  <Kanban className="h-3.5 w-3.5" />
                  Kanban
                </button>
              </div>
            </div>
          </div>

          {/* Summary Metrics */}
          <div className="grid divide-y divide-hairline rounded-lg border border-hairline bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-xs text-ink-muted">Total applied</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
                {currentBoard.summary.total_applied}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Passed 70+ CV gate</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-brand">
                {currentBoard.summary.passed_cv_gate}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Completed verification</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-700">
                {currentBoard.summary.completed_verification}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Average composite</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
                {currentBoard.summary.avg_final_score}
              </p>
            </div>
          </div>

          {viewMode === "table" && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {STAGE_FILTERS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStageFilter(st)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      stageFilter === st
                        ? "bg-brand text-white"
                        : "border border-hairline bg-surface text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <div className="relative min-w-[200px] max-w-xs flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search demo candidate or skill..."
                  className="w-full rounded-md border border-hairline bg-surface py-1.5 pl-8 pr-3 text-xs text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                />
              </div>
            </div>
          )}

          {viewMode === "kanban" ? (
            <KanbanBoard
              candidates={currentBoard.candidates}
              readOnly
              onSelectCandidate={setSelectedCandidate}
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
              <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
                <p className="text-sm font-semibold text-ink">
                  Ranked candidates · {currentBoard.job_title}
                </p>
                <span className="text-xs text-ink-muted">
                  Click any row to open dossier
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-hairline bg-surface-subtle/70 text-xs font-medium text-ink-muted">
                    <tr>
                      <th className="px-5 py-3">Candidate</th>
                      <th className="px-4 py-3 text-right">Final</th>
                      <th className="px-4 py-3 text-right">Resume</th>
                      <th className="px-4 py-3 text-right">Technical</th>
                      <th className="px-4 py-3">Integrity</th>
                      <th className="px-4 py-3">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {filteredCandidates.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-5 py-8 text-center text-xs text-ink-muted"
                        >
                          No demo candidates match your search or stage filter.
                        </td>
                      </tr>
                    ) : (
                      filteredCandidates.map((cand) => (
                        <tr
                          key={cand.id}
                          onClick={() => setSelectedCandidate(cand)}
                          className="cursor-pointer transition-colors hover:bg-surface-subtle/60"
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
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <CandidateDrawer
        candidate={selectedCandidate}
        jobTitle={currentBoard?.job_title ?? ""}
        readOnly
        initialNotes={
          selectedCandidate ? workspace?.notes?.[selectedCandidate.id] : undefined
        }
        onClose={() => setSelectedCandidate(null)}
      />
    </div>
  );
}
