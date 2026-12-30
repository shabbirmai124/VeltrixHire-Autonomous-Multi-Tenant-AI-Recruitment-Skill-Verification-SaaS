"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  Copy,
  CreditCard,
  ExternalLink,
  Plus,
  Power,
  Settings,
  Activity,
} from "lucide-react";
import { JobBuilderModal } from "@/components/JobBuilderModal";
import { JobEditDrawer } from "@/components/JobEditDrawer";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { UpgradeModal } from "@/components/UpgradeModal";
import { ApiError, apiRequest } from "@/lib/api";
import type { BillingStatus, EmployerJob } from "@/lib/types";

interface DashboardWorkspaceProps {
  userEmail: string;
  initialCompanyName: string;
}

export function DashboardWorkspace({
  userEmail,
  initialCompanyName,
}: DashboardWorkspaceProps) {
  const { pushToast } = useToast();
  const [jobs, setJobs] = useState<EmployerJob[]>([]);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<EmployerJob | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [jobsData, billingData] = await Promise.all([
        apiRequest<EmployerJob[]>("/api/v1/jobs", { auth: true }),
        apiRequest<BillingStatus>("/api/v1/billing/status", { auth: true }),
      ]);
      setJobs(jobsData);
      setBilling(billingData);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.detail
          : "Could not load workspace data.";
      pushToast(msg, "error");
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<EmployerJob[]>("/api/v1/jobs", { auth: true }),
      apiRequest<BillingStatus>("/api/v1/billing/status", { auth: true }),
    ])
      .then(([jobsData, billingData]) => {
        if (!active) return;
        setJobs(jobsData);
        setBilling(billingData);
      })
      .catch((err) => {
        if (!active) return;
        const msg =
          err instanceof ApiError
            ? err.detail
            : "Could not load workspace data.";
        pushToast(msg, "error");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [pushToast]);

  async function handleToggleActive(job: EmployerJob) {
    setTogglingId(job.id);
    try {
      const updated = await apiRequest<EmployerJob>(`/api/v1/jobs/${job.id}`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({ is_active: !job.is_active }),
      });
      setJobs((prev) =>
        prev.map((item) =>
          item.id === job.id ? { ...item, is_active: updated.is_active } : item
        )
      );
      pushToast(
        updated.is_active ? "Job reactivated." : "Job paused.",
        "success"
      );
      void loadWorkspace();
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setUpgradeReason(err.detail);
      } else {
        pushToast(
          err instanceof ApiError ? err.detail : "Failed to update job status.",
          "error"
        );
      }
    } finally {
      setTogglingId(null);
    }
  }

  async function handleCopyApplyLink(jobId: string) {
    const link = `${window.location.origin}/jobs/${jobId}`;
    await navigator.clipboard.writeText(link);
    pushToast("Candidate apply link copied to clipboard.", "success");
  }

  const total = jobs.reduce((sum, job) => sum + job.applicant_count, 0);
  const qualified = jobs.reduce((sum, job) => sum + job.qualified_count, 0);
  const active = jobs.filter((job) => job.is_active);
  const companyName = billing?.company_name || initialCompanyName;
  const isPro = billing?.plan_tier === "pro_monthly";
  const maxScreenings = billing?.max_screenings ?? 15;
  const screeningsUsed = billing?.screenings_used ?? 0;
  const quotaPct = isPro
    ? 100
    : Math.min(
        100,
        Math.round((screeningsUsed / Math.max(1, maxScreenings)) * 100)
      );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Hiring overview</h1>
          <p className="mt-1 break-words text-sm text-ink-muted">{companyName} · {userEmail}</p>
        </div>
        <button type="button" onClick={() => setBuilderOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-hairline-strong bg-surface-subtle px-3 py-2 text-xs font-semibold hover:border-brand">
          <Plus className="size-4 text-brand" /> Quick create
        </button>
      </div>

      {!loading && billing && (
        <div className="grid gap-4 xl:grid-cols-[1.8fr_1fr]">
          <section className="rounded-xl border border-hairline bg-surface p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><Activity className="size-4 text-brand" /> Applicant progress</h2>
              <Link href="/dashboard/analytics" className="text-xs text-ink-muted hover:text-brand">View analytics →</Link>
            </div>
            <div className="chart-grid mt-4 rounded-lg border border-hairline p-5">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-semibold">{total}</span>
                <span className="text-xs text-ink-muted">applications across {jobs.length} roles</span>
              </div>
              <div aria-hidden="true" className="mt-5 h-3 overflow-hidden rounded-sm bg-hairline-strong">
                <div className="h-full bg-brand" style={{ width: total ? Math.min(100, qualified / total * 100) + "%" : "0%" }} />
              </div>
              <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs">
                <span className="text-brand">{qualified} passed screening</span>
                <span className="text-ink-muted">{total ? Math.round(qualified / total * 100) + "% pass rate" : "Awaiting applicants"}</span>
              </div>
            </div>
          </section>
          <section className="rounded-xl border border-hairline bg-surface p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><CreditCard className="size-4 text-brand" /> Workspace usage</h2>
            <dl className="mt-3 divide-y divide-hairline text-xs">
              {[["Current plan", isPro ? "Veltrix Pro" : "Free Pilot"],
                ["Active roles", active.length],
                ["Screenings", isPro ? screeningsUsed : screeningsUsed + " / " + maxScreenings]
              ].map(([label, value]) => (
                <div className="flex justify-between gap-3 py-2.5" key={label}>
                  <dt className="text-ink-muted">{label}</dt><dd className="font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            {!isPro && <progress className="h-1.5 w-full" value={quotaPct} max="100" aria-label="Screening quota used" />}
            <Link className="mt-3 block text-xs font-medium text-brand hover:underline" href="/dashboard/billing">Manage plan →</Link>
          </section>
        </div>
      )}

      {/* Job Pipelines */}
      {loading ? (
        <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface">
          {[1, 2].map((i) => (
            <div key={i} className="p-6 space-y-3">
              <Skeleton className="h-5 w-52" />
              <Skeleton className="h-4 w-72" />
            </div>
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-hairline-strong bg-surface p-12 text-center">
          <Briefcase className="mx-auto h-8 w-8 text-ink-muted" />
          <h2 className="mt-4 font-display text-lg font-semibold text-ink">
            No hiring pipelines yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            Publish a role to get an application link you can share with candidates.
          </p>
          <Link
            href="/dashboard/jobs/new"
            className="mt-6 inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-xs font-medium text-on-brand hover:bg-brand-hover"
          >
            <Plus className="h-4 w-4" />
            Create first job
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
          <div className="border-b border-hairline px-5 py-3.5">
            <h2 className="text-sm font-semibold text-ink">
              Hiring pipelines ({jobs.length})
            </h2>
          </div>

          <div className="divide-y divide-hairline">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-col justify-between gap-4 p-5 xl:flex-row xl:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <span
                      className={`font-medium ${
                        job.is_active ? "text-positive" : "text-ink-muted"
                      }`}
                    >
                      {job.is_active ? "Active" : "Paused"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{job.location}</span>
                    <span aria-hidden="true">·</span>
                    <span>{job.experience_level}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-ink">
                    {job.title}
                  </h3>
                  <p className="font-mono tabular-nums text-xs text-ink-muted">
                    {job.applicant_count} applicants · {job.qualified_count}{" "}
                    passed {job.pass_threshold ?? 70}+ gate
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyApplyLink(job.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle whitespace-nowrap"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy apply link
                  </button>
                  <Link
                    href={`/jobs/${job.id}`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle whitespace-nowrap"
                  >
                    Public page
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setEditingJob(job)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle whitespace-nowrap"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Configure
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(job)}
                    disabled={togglingId === job.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle disabled:opacity-60 whitespace-nowrap"
                  >
                    <Power className="h-3.5 w-3.5" />
                    {job.is_active ? "Pause" : "Activate"}
                  </button>
                  <Link
                    href={`/dashboard/jobs/${job.id}`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-1.5 text-xs font-medium text-on-brand hover:bg-brand-hover whitespace-nowrap"
                  >
                    Leaderboard
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <JobBuilderModal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        onCreated={(created) => {
          setJobs((prev) => [created, ...prev]);
          void loadWorkspace();
        }}
        onPlanLimit={(reason) => setUpgradeReason(reason)}
      />

      <JobEditDrawer
        job={editingJob}
        onClose={() => setEditingJob(null)}
        onUpdated={(updated) => {
          setJobs((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          setEditingJob(null);
        }}
        onDeleted={(jobId) => {
          setJobs((prev) => prev.filter((item) => item.id !== jobId));
          setEditingJob(null);
          void loadWorkspace();
        }}
      />

      <UpgradeModal
        open={Boolean(upgradeReason)}
        onClose={() => setUpgradeReason(null)}
        reason={upgradeReason ?? ""}
      />
    </div>
  );
}
