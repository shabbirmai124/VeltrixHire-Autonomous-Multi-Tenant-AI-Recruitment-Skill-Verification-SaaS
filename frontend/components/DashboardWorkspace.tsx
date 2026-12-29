"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Copy,
  CreditCard,
  ExternalLink,
  Plus,
  Power,
  Settings,
  Users,
} from "lucide-react";
import { JobBuilderModal } from "@/components/JobBuilderModal";
import { JobEditDrawer } from "@/components/JobEditDrawer";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { UpgradeModal } from "@/components/UpgradeModal";
import { ApiError, apiRequest } from "@/lib/api";
import { APP_NAME } from "@/lib/config";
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
      {/* Workspace Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {companyName} · Signed in as {userEmail}
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            {APP_NAME} Workspace
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/analytics"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <BarChart3 className="h-3.5 w-3.5 text-slate-500" />
            Analytics
          </Link>
          <Link
            href="/dashboard/team"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Users className="h-3.5 w-3.5 text-slate-500" />
            Team
          </Link>
          <Link
            href="/dashboard/billing"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <CreditCard className="h-3.5 w-3.5 text-slate-500" />
            {isPro ? "Veltrix Pro" : "Billing"}
          </Link>
          <button
            type="button"
            onClick={() => setBuilderOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 text-blue-700" />
            Quick job
          </button>
          <Link
            href="/dashboard/jobs/new"
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Create job
          </Link>
        </div>
      </div>

      {/* Plan Quota Strip */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {isPro ? "Veltrix Pro Plan" : "Free Pilot Quota"}
            </p>
            <p className="mt-1 font-mono tabular-nums text-sm font-medium text-slate-900">
              {isPro
                ? `Unlimited jobs & screenings (${screeningsUsed} completed)`
                : `${screeningsUsed} of ${maxScreenings} automated screenings used · ${
                    billing?.active_jobs_count ?? 0
                  } of 1 active job`}
            </p>
          </div>
          {!isPro && (
            <Link
              href="/dashboard/billing"
              className="text-xs font-medium text-blue-700 hover:underline underline-offset-4 whitespace-nowrap"
            >
              Upgrade to unlimited
            </Link>
          )}
        </div>
        {!isPro && (
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded bg-slate-100">
            <div
              className={`h-full transition-all ${
                quotaPct >= 85 ? "bg-amber-600" : "bg-blue-700"
              }`}
              style={{ width: `${quotaPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Job Pipelines */}
      {loading ? (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {[1, 2].map((i) => (
            <div key={i} className="p-6 space-y-3">
              <Skeleton className="h-5 w-52" />
              <Skeleton className="h-4 w-72" />
            </div>
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-12 text-center">
          <Briefcase className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-4 font-display text-lg font-semibold text-slate-950">
            No hiring pipelines yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
            Publish your first job to generate a semantic vector target and a
            shareable candidate application link.
          </p>
          <Link
            href="/dashboard/jobs/new"
            className="mt-6 inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-4 w-4" />
            Create first job
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-950">
              Hiring pipelines ({jobs.length})
            </h2>
          </div>

          <div className="divide-y divide-slate-200">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-medium ${
                        job.is_active ? "text-emerald-700" : "text-slate-500"
                      }`}
                    >
                      {job.is_active ? "Active" : "Paused"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{job.location}</span>
                    <span aria-hidden="true">·</span>
                    <span>{job.experience_level}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-950">
                    {job.title}
                  </h3>
                  <p className="font-mono tabular-nums text-xs text-slate-500">
                    {job.applicant_count} applicants · {job.qualified_count}{" "}
                    passed {job.pass_threshold ?? 70}+ gate
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyApplyLink(job.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy apply link
                  </button>
                  <Link
                    href={`/jobs/${job.id}`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Public page
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setEditingJob(job)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Configure
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(job)}
                    disabled={togglingId === job.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                  >
                    <Power className="h-3.5 w-3.5" />
                    {job.is_active ? "Pause" : "Activate"}
                  </button>
                  <Link
                    href={`/dashboard/jobs/${job.id}`}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap"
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
