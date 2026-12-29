"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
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
              : "Sign in as an employer to view hiring analytics."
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
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to workspace
      </Link>

      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Hiring analytics &amp; evaluation logs
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Conversion funnel metrics, composite score distribution, and token
          latency logs across active pipelines.
        </p>
      </div>

      {loading ? (
        <LeaderboardSkeleton />
      ) : error || !data ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          {error ?? "Analytics unavailable."}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>{data.observability_note}</span>
            <span aria-hidden="true">·</span>
            <span>
              {data.e2b_enabled
                ? "E2B cloud sandbox active"
                : "Syntax verification sandbox active"}
            </span>
          </div>

          {/* KPI Strip */}
          <div className="grid divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-xs text-slate-500">Total applicants</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-950">
                {data.total_applicants}
              </p>
              <p className="mt-1 font-mono tabular-nums text-xs text-slate-500">
                {data.passed_cv_gate} passed configured CV gate
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Verified &amp; shortlisted</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-700">
                {data.completed_assessments} / {data.shortlisted_count}
              </p>
              <p className="mt-1 font-mono tabular-nums text-xs text-slate-500">
                Avg final score: {data.avg_final_score}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Avg evaluation latency</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-blue-700">
                {data.avg_ai_latency_ms} ms
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Parsing + embedding pipeline
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500">Tokens &amp; cost</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-950">
                {data.total_ai_tokens.toLocaleString()}
              </p>
              <p className="mt-1 font-mono tabular-nums text-xs text-emerald-700">
                ${data.total_estimated_cost_usd.toFixed(4)} USD total
              </p>
            </div>
          </div>

          {/* Score Distribution & Integrity Summary */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="text-sm font-semibold text-slate-950">
                Composite score distribution
              </h2>
              <div className="space-y-3">
                {data.score_distribution.map((bucket) => {
                  const pct = Math.round((bucket.count / maxBucket) * 100);
                  return (
                    <div key={bucket.label} className="space-y-1">
                      <div className="flex justify-between font-mono tabular-nums text-xs text-slate-600">
                        <span>{bucket.label} pts</span>
                        <span>{bucket.count} candidates</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded bg-slate-100">
                        <div
                          className="h-full rounded bg-blue-700 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-6 space-y-4">
              <h2 className="text-sm font-semibold text-slate-950">
                Integrity &amp; role conversion funnel
              </h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-md border border-emerald-200 bg-emerald-50/60 p-3">
                  <p className="text-emerald-800">Clean verified sessions</p>
                  <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-emerald-900">
                    {data.clean_sessions_count ?? 0}
                  </p>
                </div>
                <div className="rounded-md border border-amber-200 bg-amber-50/60 p-3">
                  <p className="text-amber-800">Flagged integrity events</p>
                  <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-amber-900">
                    {data.flagged_sessions_count ?? 0}
                  </p>
                </div>
              </div>
              {data.job_breakdown && data.job_breakdown.length > 0 && (
                <div className="divide-y divide-slate-200 border-t border-slate-200 pt-2 text-xs">
                  {data.job_breakdown.map((jb) => (
                    <div
                      key={jb.job_id}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <span className="truncate font-medium text-slate-900">
                        {jb.title}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-slate-600">
                        {jb.applicant_count} applied · {jb.shortlisted_count}{" "}
                        shortlisted · {jb.avg_final_score} avg
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent AI Evaluation Traces */}
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-3.5 text-sm font-semibold text-slate-950">
              Recent evaluation traces
            </div>
            {data.recent_traces.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">
                No evaluation traces recorded yet. Publish a job or process an
                application to populate metrics.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Operation</th>
                      <th className="px-4 py-3">Model</th>
                      <th className="px-4 py-3 text-right">Tokens (In / Out)</th>
                      <th className="px-4 py-3 text-right">Latency</th>
                      <th className="px-4 py-3 text-right">Est. Cost</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    {data.recent_traces.map((t) => (
                      <tr key={t.id}>
                        <td className="px-5 py-3 font-sans font-medium text-slate-950">
                          {t.operation}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{t.model}</td>
                        <td className="px-4 py-3 text-right text-slate-600">
                          {t.prompt_tokens} / {t.completion_tokens}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-600">
                          {t.latency_ms} ms
                        </td>
                        <td className="px-4 py-3 text-right text-slate-900">
                          ${t.estimated_cost_usd.toFixed(6)}
                        </td>
                        <td className="px-4 py-3 font-sans text-emerald-700">
                          {t.status}
                        </td>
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
