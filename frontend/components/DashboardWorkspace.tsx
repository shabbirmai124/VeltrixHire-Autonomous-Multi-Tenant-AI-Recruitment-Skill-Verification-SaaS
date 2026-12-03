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
  ShieldCheck,
  Users,
} from "lucide-react";
import { SignOutButton } from "@/components/SignOutButton";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { UpgradeModal } from "@/components/ui/UpgradeModal";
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
          : "Could not load workspace data from backend.";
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
            : "Backend unavailable — start FastAPI on port 8000.";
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
    : Math.min(100, Math.round((screeningsUsed / Math.max(1, maxScreenings)) * 100));

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-7">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            {companyName} · Authenticated Workspace
          </div>
          <h1 className="mt-3 text-2xl font-bold text-white sm:text-3xl">
            Welcome to {APP_NAME}, {companyName}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Signed in as <span className="text-slate-200">{userEmail}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/analytics"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <BarChart3 className="h-3.5 w-3.5 text-indigo-400" />
            Analytics &amp; AI Traces
          </Link>
          <Link
            href="/dashboard/team"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Users className="h-3.5 w-3.5 text-indigo-400" />
            Team &amp; Settings
          </Link>
          <Link
            href="/dashboard/billing"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <CreditCard className="h-3.5 w-3.5 text-indigo-400" />
            {isPro ? "Veltrix Pro" : "Billing"}
          </Link>
          <Link
            href="/dashboard/jobs/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Create New Job
          </Link>
          <SignOutButton />
        </div>
      </div>

      {/* SaaS Usage Quota Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {isPro ? "Veltrix Pro Plan" : "Free Pilot Quota"}
            </p>
            <p className="mt-1 text-sm text-slate-200">
              {isPro
                ? `Unlimited jobs & screenings (${screeningsUsed} completed)`
                : `${screeningsUsed} of ${maxScreenings} automated AI screenings used · ${
                    billing?.active_jobs_count ?? 0
                  } of 1 active job`}
            </p>
          </div>
          {!isPro && (
            <Link
              href="/dashboard/billing"
              className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
            >
              Upgrade to Unlimited →
            </Link>
          )}
        </div>
        {!isPro && (
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all ${
                quotaPct >= 85 ? "bg-amber-500" : "bg-indigo-500"
              }`}
              style={{ width: `${quotaPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Employer Job Pipelines */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 space-y-3"
            >
              <Skeleton className="h-5 w-52" />
              <Skeleton className="h-4 w-72" />
            </div>
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center">
          <Briefcase className="mx-auto h-9 w-9 text-slate-500" />
          <h2 className="mt-4 text-lg font-semibold text-white">
            No hiring pipelines created yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
            Publish your first job with Gemini AI Write Description to generate a
            768-dim vector target and shareable candidate apply link.
          </p>
          <Link
            href="/dashboard/jobs/new"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Create Your First Job
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-white">
            Your Hiring Pipelines ({jobs.length})
          </h2>
          {jobs.map((job) => (
            <div
              key={job.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-6 lg:flex-row lg:items-center"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      job.is_active
                        ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border border-slate-700 bg-slate-800 text-slate-400"
                    }`}
                  >
                    {job.is_active ? "Active" : "Paused"}
                  </span>
                  <span className="text-xs text-slate-400">
                    {job.location} · {job.experience_level}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white">{job.title}</h3>
                <p className="font-mono text-xs text-slate-400">
                  {job.applicant_count} applicants · {job.qualified_count} passed
                  70+ skill gate
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyApplyLink(job.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Candidate Link
                </button>
                <Link
                  href={`/jobs/${job.id}`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  Public Page
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => void handleToggleActive(job)}
                  disabled={togglingId === job.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-60"
                >
                  <Power className="h-3.5 w-3.5" />
                  {job.is_active ? "Pause" : "Activate"}
                </button>
                <Link
                  href={`/dashboard/jobs/${job.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  Leaderboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <UpgradeModal
        open={Boolean(upgradeReason)}
        onClose={() => setUpgradeReason(null)}
        reason={upgradeReason ?? ""}
      />
    </div>
  );
}
