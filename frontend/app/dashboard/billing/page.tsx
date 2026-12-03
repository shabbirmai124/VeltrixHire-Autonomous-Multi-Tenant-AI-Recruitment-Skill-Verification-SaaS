"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CreditCard,
  ExternalLink,
  Loader2,
  Smartphone,
} from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import type { BillingStatus, UpgradeRequestResult } from "@/lib/types";

export default function BillingPage() {
  const { pushToast } = useToast();
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const [paymentMethod, setPaymentMethod] = useState<
    "bkash" | "nagad" | "bank_transfer"
  >("bkash");
  const [phone, setPhone] = useState("");
  const [txRef, setTxRef] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<BillingStatus>("/api/v1/billing/status", { auth: true })
      .then((data) => {
        if (active) setBilling(data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleLocalRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<UpgradeRequestResult>(
        "/api/v1/billing/upgrade-request",
        {
          method: "POST",
          auth: true,
          body: JSON.stringify({
            payment_method: paymentMethod,
            contact_phone: phone.trim(),
            transaction_reference: txRef.trim() || null,
            notes: notes.trim() || null,
          }),
        }
      );
      setSubmittedMsg(res.message);
      pushToast("Upgrade request submitted successfully!", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError
          ? err.detail
          : "Sign in as an employer to submit an upgrade request.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Workspace
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">
          Plans &amp; Entitlements
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Start free on Free Pilot, or unlock unlimited active pipelines and AI
          screenings with Veltrix Pro.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-28 w-full" />
      ) : billing ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
            Current Workspace Usage — {billing.company_name}
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-3 text-sm">
            <div>
              <p className="text-slate-400">Active Plan</p>
              <p className="mt-0.5 font-mono font-semibold text-white">
                {billing.plan_tier === "pro_monthly"
                  ? "Veltrix Pro (Unlimited)"
                  : "Free Pilot"}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Active Jobs</p>
              <p className="mt-0.5 font-mono font-semibold text-white">
                {billing.active_jobs_count} /{" "}
                {billing.max_active_jobs ?? "Unlimited"}
              </p>
            </div>
            <div>
              <p className="text-slate-400">AI Screenings</p>
              <p className="mt-0.5 font-mono font-semibold text-white">
                {billing.screenings_used} /{" "}
                {billing.max_screenings ?? "Unlimited"}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 md:grid-cols-2">
        {/* Global Stripe Card */}
        <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/20 p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-indigo-300">
              <CreditCard className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wide">
                Global Startups (Stripe)
              </span>
            </div>
            <h2 className="text-2xl font-bold text-white">
              $49 <span className="text-sm font-normal text-slate-400">/ month</span>
            </h2>
            <ul className="space-y-2 text-sm text-slate-300">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />
                Unlimited active job pipelines
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />
                Unlimited hybrid pgvector + Gemini screenings
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />
                Priority evaluation throughput &amp; PDF signed archives
              </li>
            </ul>
          </div>

          {billing?.stripe_payment_link ? (
            <a
              href={billing.stripe_payment_link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Checkout via Stripe ($49/mo)
              <ExternalLink className="h-4 w-4" />
            </a>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs text-slate-400">
              Set <code className="font-mono text-indigo-300">STRIPE_PAYMENT_LINK</code> in{" "}
              <code className="font-mono">backend/.env</code> to enable 1-click
              Stripe Checkout here.
            </div>
          )}
        </div>

        {/* Local Bangladesh bKash / Nagad / Bank Onboarding */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
          <div className="flex items-center gap-2 text-emerald-300">
            <Smartphone className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              Bangladesh Teams (bKash / Nagad / Bank)
            </span>
          </div>
          <h2 className="text-2xl font-bold text-white">
            BDT 4,999{" "}
            <span className="text-sm font-normal text-slate-400">/ month</span>
          </h2>

          {submittedMsg ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              {submittedMsg}
            </div>
          ) : (
            <form onSubmit={(e) => void handleLocalRequest(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as "bkash" | "nagad" | "bank_transfer"
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="bkash">bKash Merchant / Personal</option>
                  <option value="nagad">Nagad</option>
                  <option value="bank_transfer">Bank Transfer (BEFTN / NPSB)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Contact Phone / WhatsApp
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+88017XXXXXXXX"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Transaction Reference (Optional for 14-day pilot)
                </label>
                <input
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="TrxID or 'Request 14-Day Pilot'"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Team Notes (Optional)
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Hiring 2 backend engineers this month"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Request Pro Activation
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
