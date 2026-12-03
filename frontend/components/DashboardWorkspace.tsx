"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  Copy,
  ExternalLink,
  Plus,
  Power,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { JobEditDrawer } from "@/components/JobEditDrawer";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { UpgradeModal } from "@/components/ui/UpgradeModal";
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
  const [editingJob, setEditingJob] = useState<EmployerJob | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused">(
    "all"
  );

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
        prev.map((item) => (item.id === job.id ? updated : item))
      );
      pushToast(
        updated.is_active ? "Role pipeline activated." : "Role pipeline paused.",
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

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((j) => {
      if (statusFilter === "active" && !j.is_active) return false;
      if (statusFilter === "paused" && j.is_active) return false;
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.department.toLowerCase().includes(q) ||
        j.location.toLowerCase().includes(q) ||
        j.required_skills.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [jobs, searchQuery, statusFilter]);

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

  const totalApplicants = jobs.reduce((s, j) => s + j.applicant_count, 0);
  const totalQualified = jobs.reduce((s, j) => s + j.qualified_count, 0);
  const passRate = totalApplicants
    ? Math.round((totalQualified / totalApplicants) * 100)
    : 0;
  const activeCount = jobs.filter((j) => j.is_active).length;

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-medium text-ink-muted">
            {companyName} · Signed in as {userEmail}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Hiring pipelines
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/candidates"
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
          >
            Browse talent pool
          </Link>
          <Link
            href="/dashboard/jobs/new"
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Create role
          </Link>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid divide-y divide-hairline rounded-lg border border-hairline bg-surface sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <p className="text-xs text-ink-muted">Active roles</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
            {activeCount}{" "}
            <span className="text-sm font-normal text-ink-muted">
              / {jobs.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-ink-muted">Multi-tenant pipelines</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-ink-muted">Total applicants</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
            {totalApplicants}
          </p>
          <p className="mt-1 text-xs text-ink-muted">Across all roles</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-ink-muted">CV gate pass rate</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-brand">
            {passRate}%
          </p>
          <p className="mt-1 font-mono tabular-nums text-xs text-ink-muted">
            {totalQualified} verified invites issued
          </p>
        </div>
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">
              {isPro ? "Veltrix Pro" : "Free Pilot quota"}
            </p>
            {!isPro && (
              <Link
                href="/dashboard/billing"
                className="text-xs font-medium text-brand hover:underline"
              >
                Upgrade
              </Link>
            )}
          </div>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
            {isPro ? "Unlimited" : `${screeningsUsed} / ${maxScreenings}`}
          </p>
          {!isPro ? (
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-surface-subtle">
              <div
                className={`h-full transition-all ${
                  quotaPct >= 85 ? "bg-amber-600" : "bg-brand"
                }`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          ) : (
            <p className="mt-1 font-mono tabular-nums text-xs text-emerald-700">
              {screeningsUsed} completed screenings
            </p>
          )}
        </div>
      </div>

      {/* Search & Status Filters */}
      {!loading && jobs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search role title, department, location, or skill..."
              className="w-full rounded-md border border-hairline bg-surface py-1.5 pl-9 pr-3 text-xs text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-md border border-hairline bg-surface-subtle p-0.5">
            {(["all", "active", "paused"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  statusFilter === tab
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Job Pipelines */}
      {loading ? (
        <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface">
          {[1, 2].map((i) => (
            <div key={i} className="space-y-3 p-6">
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
            Publish your first job to generate a semantic vector target and a
            shareable candidate application link.
          </p>
          <Link
            href="/dashboard/jobs/new"
            className="mt-6 inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
          >
            <Plus className="h-4 w-4" />
            Create first job
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
          <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
            <h2 className="text-sm font-semibold text-ink">
              Role pipelines ({filteredJobs.length})
            </h2>
            <span className="font-mono text-xs text-ink-muted">
              Threshold &amp; assessment duration configurable per role
            </span>
          </div>

          {filteredJobs.length === 0 ? (
            <p className="p-8 text-center text-xs text-ink-muted">
              No roles match your current search or filter criteria.
            </p>
          ) : (
            <div className="divide-y divide-hairline">
              {filteredJobs.map((job) => {
                const gate = job.pass_threshold ?? 70;
                const mins = job.assessment_minutes ?? 12;
                return (
                  <div
                    key={job.id}
                    className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        <span
                          className={`font-medium ${
                            job.is_active ? "text-emerald-700" : "text-ink-muted"
                          }`}
                        >
                          {job.is_active ? "Active" : "Paused"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{job.department}</span>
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
                        passed {gate}+ gate · {mins}m timed assessment
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyApplyLink(job.id)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy link
                      </button>
                      <Link
                        href={`/jobs/${job.id}`}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
                      >
                        Public page
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setEditingJob(job)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        Configure
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleActive(job)}
                        disabled={togglingId === job.id}
                        className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink disabled:opacity-60 whitespace-nowrap"
                      >
                        <Power className="h-3.5 w-3.5" />
                        {job.is_active ? "Pause" : "Activate"}
                      </button>
                      <Link
                        href={`/dashboard/jobs/${job.id}`}
                        className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover whitespace-nowrap"
                      >
                        Leaderboard
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <JobEditDrawer
        job={editingJob}
        onClose={() => setEditingJob(null)}
        onUpdated={(updated) => {
          setJobs((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
        }}
        onDeleted={(jobId) => {
          setJobs((prev) => prev.filter((item) => item.id !== jobId));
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
