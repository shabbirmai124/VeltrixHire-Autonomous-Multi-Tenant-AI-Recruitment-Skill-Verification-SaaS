"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Download,
  Eye,
  Kanban,
  ListOrdered,
  Lock,
  Users,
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
            : "Start the FastAPI backend on port 8000 to load the live demo."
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
    const header = "Candidate,Email,Stage,Final Score,CV Match,Live Test,Tab Switches";
    const rows = currentBoard.candidates.map(
      (c) =>
        `"${c.candidate_name}","${c.candidate_email}","${c.stage}",${c.final_score},${c.match_score},${c.technical_score},${c.tab_switches}`
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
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
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-500/30 bg-indigo-950/25 p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300">
            <Eye className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-white">
                {workspace?.company_name ?? "Acme Cloud Systems"} — Interactive Demo
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                <Lock className="h-3 w-3" />
                Read-Only Mode
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Pre-loaded with 2 tech roles and 10 AI-screened candidates. Switch
              between Ranked Table and Kanban Pipeline or inspect any candidate drawer.
            </p>
          </div>
        </div>

        <Link
          href="/signup"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          Create Real Workspace
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {error ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
          {error}
        </div>
      ) : !workspace || !currentBoard ? (
        <LeaderboardSkeleton />
      ) : (
        <>
          {/* Role Switcher & View Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2.5">
              {workspace.jobs.map((job) => {
                const active = job.id === selectedJobId;
                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => setSelectedJobId(job.id)}
                    className={`rounded-xl border px-4 py-2.5 text-left transition ${
                      active
                        ? "border-indigo-500 bg-indigo-500/15 text-white"
                        : "border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <p className="text-sm font-semibold">{job.title}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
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
                  Table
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
                  Kanban
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Total Applied</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">
                {currentBoard.summary.total_applied}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Passed 70+ CV Gate</p>
              <p className="mt-1 font-mono text-2xl font-bold text-indigo-300">
                {currentBoard.summary.passed_cv_gate}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Completed Verification</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {currentBoard.summary.completed_verification}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Avg Composite Score</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">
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
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/40">
              <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Users className="h-4 w-4 text-indigo-400" />
                  Ranked Talent Leaderboard — {currentBoard.job_title}
                </div>
                <span className="text-xs text-slate-400">
                  Click any row for AI report
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 bg-slate-950/60 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Candidate</th>
                      <th className="px-4 py-3">Final Score</th>
                      <th className="px-4 py-3">CV Match</th>
                      <th className="px-4 py-3">Live Test</th>
                      <th className="px-4 py-3">Integrity</th>
                      <th className="px-4 py-3">Stage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {currentBoard.candidates.map((cand) => (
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
        </>
      )}

      <CandidateDrawer
        candidate={selectedCandidate}
        jobTitle={currentBoard?.job_title ?? ""}
        readOnly
        onClose={() => setSelectedCandidate(null)}
      />
    </div>
  );
}
