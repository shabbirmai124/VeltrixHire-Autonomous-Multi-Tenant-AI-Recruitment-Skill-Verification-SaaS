"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LeaderboardSkeleton } from "@/components/ui/Skeleton";
import { WorkspaceAuthNotice } from "@/components/ui/WorkspaceAuthNotice";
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

  const totalApplied = Math.max(1, data?.total_applicants ?? 1);
  const funnelSteps = data
    ? [
        {
          label: "Resumes ingested",
          count: data.total_applicants,
          pct: 100,
          barColor: "bg-ink-secondary",
        },
        {
          label: "Passed CV gate",
          count: data.passed_cv_gate,
          pct: Math.round((data.passed_cv_gate / totalApplied) * 100),
          barColor: "bg-brand",
        },
        {
          label: "Completed live verification",
          count: data.completed_assessments,
          pct: Math.round((data.completed_assessments / totalApplied) * 100),
          barColor: "bg-emerald-700",
        },
        {
          label: "Shortlisted for interview",
          count: data.shortlisted_count,
          pct: Math.round((data.shortlisted_count / totalApplied) * 100),
          barColor: "bg-emerald-600",
        },
      ]
    : [];

  const cleanCount = data?.clean_sessions_count ?? 0;
  const flaggedCount = data?.flagged_sessions_count ?? 0;
  const totalAssessed = cleanCount + flaggedCount;
  const integrityCleanRate = totalAssessed
    ? Math.round((cleanCount / totalAssessed) * 100)
    : 100;

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Hiring analytics &amp; evaluation logs
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Conversion funnel metrics, session integrity telemetry, per-role
          throughput, and token latency logs.
        </p>
      </div>

      {loading ? (
        <LeaderboardSkeleton />
      ) : error || !data ? (
        <WorkspaceAuthNotice message={error ?? "Analytics unavailable."} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span>{data.observability_note}</span>
            <span aria-hidden="true">·</span>
            <span>
              {data.e2b_enabled
                ? "E2B cloud sandbox active"
                : "Syntax verification sandbox active"}
            </span>
          </div>

          {/* KPI Strip */}
          <div className="grid divide-y divide-hairline rounded-lg border border-hairline bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-xs text-ink-muted">Total applicants</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
                {data.total_applicants}
              </p>
              <p className="mt-1 font-mono tabular-nums text-xs text-ink-muted">
                {data.passed_cv_gate} passed CV gate
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Verified &amp; shortlisted</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-700">
                {data.completed_assessments} / {data.shortlisted_count}
              </p>
              <p className="mt-1 font-mono tabular-nums text-xs text-ink-muted">
                Avg composite: {data.avg_final_score}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Clean session rate</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-brand">
                {integrityCleanRate}%
              </p>
              <p className="mt-1 font-mono tabular-nums text-xs text-ink-muted">
                {cleanCount} clean · {flaggedCount} flagged
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ink-muted">Tokens &amp; cost</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
                {data.total_ai_tokens.toLocaleString()}
              </p>
              <p className="mt-1 font-mono tabular-nums text-xs text-emerald-700">
                ${data.total_estimated_cost_usd.toFixed(4)} USD ·{" "}
                {data.avg_ai_latency_ms}ms avg
              </p>
            </div>
          </div>

          {/* Funnel & Score Distribution */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4 rounded-lg border border-hairline bg-surface p-6">
              <h2 className="text-sm font-semibold text-ink">
                Hiring conversion funnel
              </h2>
              <div className="space-y-3.5">
                {funnelSteps.map((step) => (
                  <div key={step.label} className="space-y-1">
                    <div className="flex justify-between font-mono tabular-nums text-xs text-ink-secondary">
                      <span className="font-sans font-medium text-ink">
                        {step.label}
                      </span>
                      <span>
                        {step.count} ({step.pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded bg-surface-subtle">
                      <div
                        className={`h-full rounded transition-all ${step.barColor}`}
                        style={{ width: `${step.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 rounded-lg border border-hairline bg-surface p-6">
              <h2 className="text-sm font-semibold text-ink">
                Composite score distribution
              </h2>
              <div className="space-y-3.5">
                {data.score_distribution.map((bucket) => {
                  const pct = Math.round((bucket.count / maxBucket) * 100);
                  return (
                    <div key={bucket.label} className="space-y-1">
                      <div className="flex justify-between font-mono tabular-nums text-xs text-ink-secondary">
                        <span>{bucket.label} pts</span>
                        <span>{bucket.count} candidates</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded bg-surface-subtle">
                        <div
                          className="h-full rounded bg-brand transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Per-Role Breakdown Table */}
          {data.job_breakdown && data.job_breakdown.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
              <div className="border-b border-hairline px-5 py-3.5 text-sm font-semibold text-ink">
                Pipeline performance by role
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-hairline bg-surface-subtle/70 font-medium text-ink-muted">
                    <tr>
                      <th className="px-5 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Applied</th>
                      <th className="px-4 py-3 text-right">CV Qualified</th>
                      <th className="px-4 py-3 text-right">Verified</th>
                      <th className="px-4 py-3 text-right">Shortlisted</th>
                      <th className="px-4 py-3 text-right">Avg Composite</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {data.job_breakdown.map((jb) => (
                      <tr key={jb.job_id} className="hover:bg-surface-subtle/40">
                        <td className="px-5 py-3">
                          <Link
                            href={`/dashboard/jobs/${jb.job_id}`}
                            className="font-medium text-ink hover:text-brand hover:underline"
                          >
                            {jb.title}
                          </Link>
                          <p className="text-[11px] text-ink-muted">
                            {jb.department}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              jb.is_active
                                ? "font-medium text-emerald-700"
                                : "text-ink-muted"
                            }
                          >
                            {jb.is_active ? "Active" : "Paused"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-ink-secondary">
                          {jb.total_applicants}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-brand">
                          {jb.passed_cv_gate}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {jb.completed_assessments}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">
                          {jb.shortlisted_count}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-ink">
                          {jb.avg_final_score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Recent Evaluation Traces */}
          <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
            <div className="border-b border-hairline px-5 py-3.5 text-sm font-semibold text-ink">
              Recent evaluation traces
            </div>
            {data.recent_traces.length === 0 ? (
              <p className="p-6 text-xs text-ink-muted">
                No evaluation traces recorded yet. Publish a job or process an
                application to populate metrics.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-hairline bg-surface-subtle/70 font-medium text-ink-muted">
                    <tr>
                      <th className="px-5 py-3">Operation</th>
                      <th className="px-4 py-3">Model</th>
                      <th className="px-4 py-3 text-right">Tokens (In / Out)</th>
                      <th className="px-4 py-3 text-right">Latency</th>
                      <th className="px-4 py-3 text-right">Est. Cost</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono tabular-nums">
                    {data.recent_traces.map((t) => (
                      <tr key={t.id}>
                        <td className="px-5 py-3 font-sans font-medium text-ink">
                          {t.operation}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          {t.model}
                        </td>
                        <td className="px-4 py-3 text-right text-ink-secondary">
                          {t.prompt_tokens} / {t.completion_tokens}
                        </td>
                        <td className="px-4 py-3 text-right text-ink-secondary">
                          {t.latency_ms} ms
                        </td>
                        <td className="px-4 py-3 text-right text-ink">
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
