"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, Kanban, ListOrdered } from "lucide-react";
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
import { escapeCsvCell } from "@/lib/url";
import type { DemoWorkspace, LeaderboardCandidate } from "@/lib/types";

export default function DemoWorkspacePage() {
  const { pushToast } = useToast();
  const [workspace, setWorkspace] = useState<DemoWorkspace | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [viewMode, setViewMode] = useState<"table" | "kanban">("table");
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

  function handleExportDemoCsv() {
    if (!currentBoard) return;
    const header =
      "Candidate,Email,Stage,Final Score,CV Match,Live Test,Tab Switches";
    const rows = currentBoard.candidates.map((c) =>
      [
        escapeCsvCell(c.candidate_name),
        escapeCsvCell(c.candidate_email),
        escapeCsvCell(c.stage),
        c.final_score,
        c.match_score,
        c.technical_score,
        c.tab_switches,
      ].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], {
      type: "text/csv",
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
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Interactive Workspace Preview · Read-only sample
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950">
            {workspace?.company_name ?? "Acme Cloud Systems"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pre-loaded with {workspace ? workspace.jobs.length : 3} engineering
            roles and{" "}
            {workspace
              ? workspace.jobs.reduce((acc, j) => acc + j.applicant_count, 0)
              : 14}{" "}
            screened applicants. Select any candidate row to inspect their AI
            dossier and test transcript.
          </p>
        </div>

        <Link
          href="/signup"
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
        >
          Create workspace
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p role="alert">{error}</p>
          <button type="button" className="mt-3 font-semibold underline" onClick={() => window.location.reload()}>Retry demo</button>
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
                    aria-pressed={active}
                    onClick={() => setSelectedJobId(job.id)}
                    className={`rounded-md border px-3.5 py-2 text-left transition-colors ${
                      active
                        ? "border-blue-700 bg-blue-50/70 text-slate-950"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <p className="text-sm font-semibold">{job.title}</p>
                    <p className="mt-0.5 font-mono tabular-nums text-xs text-slate-500">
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
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  aria-pressed={viewMode === "table"}
                  onClick={() => setViewMode("table")}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === "table"
                      ? "bg-white text-slate-950 shadow-xs"
                      : "text-slate-600 hover:text-slate-950"
                  }`}
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                  Table
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "kanban"}
                  onClick={() => setViewMode("kanban")}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    viewMode === "kanban"
                      ? "bg-white text-slate-950 shadow-xs"
                      : "text-slate-600 hover:text-slate-950"
                  }`}
                >
                  <Kanban className="h-3.5 w-3.5" />
                  Kanban
                </button>
              </div>
            </div>
          </div>

          {/* Summary Metrics */}
          <div className="grid divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-xs text-slate-500">Total applied</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-950">
                {currentBoard.summary.total_applied}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Passed 70+ CV gate</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-blue-700">
                {currentBoard.summary.passed_cv_gate}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Completed verification</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-700">
                {currentBoard.summary.completed_verification}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Average composite</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-950">
                {currentBoard.summary.avg_final_score}
              </p>
            </div>
          </div>

          {viewMode === "kanban" ? (
            <KanbanBoard
              candidates={currentBoard.candidates}
              readOnly
              onSelectCandidate={setSelectedCandidate}
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
                <p className="text-sm font-semibold text-slate-950">
                  Ranked candidates · {currentBoard.job_title}
                </p>
                <span className="text-xs text-slate-500">
                  Click any row to open dossier
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Candidate</th>
                      <th className="px-4 py-3 text-right">Final</th>
                      <th className="px-4 py-3 text-right">Resume</th>
                      <th className="px-4 py-3 text-right">Technical</th>
                      <th className="px-4 py-3">Integrity</th>
                      <th className="px-4 py-3">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {currentBoard.candidates.map((cand) => (
                      <tr
                        key={cand.id}
                        onClick={() => setSelectedCandidate(cand)}
                        className="cursor-pointer transition-colors hover:bg-slate-50"
                      >
                        <td className="px-5 py-3.5">
                          <button type="button" className="text-left font-medium text-blue-700 hover:underline"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedCandidate(cand);
                            }}>
                            {cand.candidate_name}
                          </button>
                          <p className="text-xs text-slate-500">
                            {cand.years_of_experience} yrs ·{" "}
                            {cand.extracted_skills.slice(0, 3).join(", ")}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <ScoreBadge score={cand.final_score} />
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs text-slate-600">
                          {cand.match_score.toFixed(1)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono tabular-nums text-xs text-slate-600">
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
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-950 p-5 text-sm text-white">
        <span>Want to try this workflow with your team?</span>
        <div className="flex gap-4 font-semibold">
          <Link href="/#pricing" className="underline underline-offset-4">Compare plans</Link>
          <Link href="/#licensing" className="underline underline-offset-4">Licensing</Link>
        </div>
      </div>

      <CandidateDrawer
        candidate={selectedCandidate}
        jobTitle={currentBoard?.job_title ?? ""}
        readOnly
        onClose={() => setSelectedCandidate(null)}
      />
    </div>
  );
}
