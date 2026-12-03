"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, ArrowLeft, BarChart3, Cpu, Terminal } from "lucide-react";
import { LeaderboardSkeleton } from "@/components/ui/Skeleton";
import { ApiError, apiRequest } from "@/lib/api";
import type { AnalyticsOverview } from "@/lib/types";

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AnalyticsOverview>("/api/v1/analytics/overview", { auth: true })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.detail
              : "Sign in as an employer to view hiring analytics & AI traces."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const maxBucket =
    data?.score_distribution.reduce((m, b) => Math.max(m, b.count), 1) ?? 1;

  return (
    <div className="space-y-6">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Workspace
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">
          Hiring Analytics &amp; AI Observability
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Real-time conversion funnel, composite score distributions, and Gemini
          token/latency trace logs.
        </p>
      </div>

      {loading ? (
        <LeaderboardSkeleton />
      ) : error || !data ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
          {error ?? "Analytics unavailable."}
        </div>
      ) : (
        <>
          {/* Integration Telemetry Badges */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
                data.langfuse_enabled
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              {data.observability_note}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
                data.e2b_enabled
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 bg-slate-900 text-slate-300"
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              {data.e2b_enabled
                ? "E2B Cloud Code Sandbox Active"
                : "AST Syntax Verification Active (E2B Ready)"}
            </span>
          </div>

          {/* KPI Grid */}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Total Applicants</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">
                {data.total_applicants}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {data.passed_cv_gate} passed 70+ CV gate
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Verified &amp; Shortlisted</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {data.completed_assessments} / {data.shortlisted_count}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Avg final score: {data.avg_final_score}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Avg AI Step Latency</p>
              <p className="mt-1 font-mono text-2xl font-bold text-indigo-300">
                {data.avg_ai_latency_ms} ms
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Across Gemini 2.5 Flash + embeddings
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
              <p className="text-xs text-slate-400">Tokens &amp; Est. Cost</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white">
                {data.total_ai_tokens.toLocaleString()}
              </p>
              <p className="mt-1 font-mono text-[11px] text-emerald-300">
                ${data.total_estimated_cost_usd.toFixed(4)} USD total
              </p>
            </div>
          </div>

          {/* Score Distribution Histogram */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <BarChart3 className="h-4 w-4 text-indigo-400" />
              Composite Score Distribution
            </div>
            <div className="space-y-3">
              {data.score_distribution.map((bucket) => {
                const pct = Math.round((bucket.count / maxBucket) * 100);
                return (
                  <div key={bucket.label} className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span className="font-mono">{bucket.label} pts</span>
                      <span className="font-mono">{bucket.count} candidates</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-indigo-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent AI Agent Traces */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/40">
            <div className="flex items-center gap-2 border-b border-slate-800 px-5 py-3.5 text-sm font-semibold text-white">
              <Cpu className="h-4 w-4 text-indigo-400" />
              Recent AI Pipeline Traces
            </div>
            {data.recent_traces.length === 0 ? (
              <p className="p-6 text-xs text-slate-400">
                No AI traces logged yet. Publish a job or process an application to
                stream live trace telemetry here.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/60 uppercase text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Operation</th>
                      <th className="px-4 py-3">Model</th>
                      <th className="px-4 py-3">Tokens (In/Out)</th>
                      <th className="px-4 py-3">Latency</th>
                      <th className="px-4 py-3">Est. Cost</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {data.recent_traces.map((t) => (
                      <tr key={t.id}>
                        <td className="px-5 py-3 font-sans font-medium text-white">
                          {t.operation}
                        </td>
                        <td className="px-4 py-3 text-indigo-300">{t.model}</td>
                        <td className="px-4 py-3 text-slate-300">
                          {t.prompt_tokens} / {t.completion_tokens}
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {t.latency_ms} ms
                        </td>
                        <td className="px-4 py-3 text-emerald-300">
                          ${t.estimated_cost_usd.toFixed(6)}
                        </td>
                        <td className="px-4 py-3 text-emerald-400">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
