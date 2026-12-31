"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ExternalLink, Loader2 } from "lucide-react";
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

  const [opening, setOpening] = useState<"checkout" | "portal" | null>(null);
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const result = new URLSearchParams(window.location.search).get("checkout");
    async function refresh(attempt: number) {
      try {
        const status = await apiRequest<BillingStatus>("/api/v1/billing/status", { auth: true });
        if (!active) return;
        setBilling(status);
        if (result === "cancel") setNotice("Checkout was canceled. Your plan is unchanged.");
        if (result === "success") {
          if (status.plan_tier === "pro_monthly") {
            setNotice("Veltrix Pro is active. You can now publish additional roles.");
          } else if (attempt < 6) {
            setNotice("Checking your subscription with Stripe…");
            timer = setTimeout(() => void refresh(attempt + 1), 2500);
          } else {
            setNotice("Payment confirmation is pending. Refresh this page before trying again.");
          }
        }
      } catch (error) {
        if (active && (!(error instanceof ApiError) || error.status !== 401)) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void refresh(0);
    return () => { active = false; clearTimeout(timer); };
  }, []);

  async function openStripe(action: "checkout" | "portal") {
    setOpening(action);
    try {
      const result = await apiRequest<{ url: string }>(`/api/billing/${action}`, { method: "POST", auth: true });
      const url = new URL(result.url);
      if (url.protocol !== "https:" || !["checkout.stripe.com", "billing.stripe.com"].includes(url.hostname))
        throw new Error("Unexpected checkout address");
      window.location.assign(url.href);
    } catch (error) {
      pushToast(error instanceof ApiError ? error.detail : "Unable to open Stripe. Please retry.", "error");
      setOpening(null);
    }
  }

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
      pushToast("Upgrade request submitted.", "success");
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
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to workspace
      </Link>

      <div className="border-b border-slate-200 pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Plans &amp; billing
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Start on Free Pilot or unlock unlimited active pipelines and automated
          screenings with Veltrix Pro.
        </p>
      </div>

      {notice && <p role="status" className="rounded-lg bg-blue-50 p-4 text-sm text-blue-900">{notice}</p>}
      {loading ? (
        <Skeleton className="h-24 w-full" />
      ) : loadError ? (
        <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm">Could not update billing status. <button className="underline" onClick={() => window.location.reload()}>Retry</button></p>
      ) : billing ? (
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <p className="text-xs font-medium text-slate-500">
            Current workspace usage · {billing.company_name}
          </p>
          <dl className="mt-4 grid gap-4 sm:grid-cols-3 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Active plan</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-950">
                {billing.plan_tier === "pro_monthly"
                  ? "Veltrix Pro (Unlimited)"
                  : "Free Pilot"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Active jobs</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-950">
                {billing.active_jobs_count} /{" "}
                {billing.max_active_jobs ?? "Unlimited"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Screenings used</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-slate-950">
                {billing.screenings_used} /{" "}
                {billing.max_screenings ?? "Unlimited"}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm">
          <p className="mr-auto">Sign in to check usage and manage your subscription.</p>
          <Link href="/login" className="secondary-action px-4 py-2">Sign in</Link>
          <Link href="/signup" className="primary-action px-4 py-2">Start free pilot</Link>
        </div>
      )}

      <div className="grid divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white md:grid-cols-2 md:divide-x md:divide-y-0">
        {/* Global Stripe */}
        <div className="flex flex-col justify-between p-7 space-y-6">
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-blue-700">
                Global checkout (Stripe)
              </p>
              <h2 className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-950">
                $49{" "}
                <span className="font-sans text-sm font-normal text-slate-500">
                  / month
                </span>
              </h2>
            </div>

            <ul className="space-y-2.5 border-t border-slate-200 pt-4 text-sm text-slate-700">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-blue-700" />
                Unlimited active job pipelines
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-blue-700" />
                Unlimited semantic vector &amp; rubric screenings
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-blue-700" />
                Priority evaluation &amp; signed PDF downloads
              </li>
            </ul>
          </div>

          {billing?.billing_owner === false ? (
            <p className="text-sm text-slate-600">Only your workspace owner can manage payments.</p>
          ) : billing?.stripe_enabled ? (
            <div className="space-y-3">
              {billing.cancel_pending && <p className="text-sm">Your subscription is scheduled to end. See Stripe for the exact date.</p>}
              {billing.stripe_status && !["active", "none"].includes(billing.stripe_status) &&
                <p className="text-sm text-amber-800">Subscription status is {billing.stripe_status.replaceAll("_", " ")}. Check your payment details in Stripe.</p>}
              {billing.plan_tier === "free_pilot" && (!billing.stripe_status || billing.stripe_status === "none") &&
                <button disabled={!!opening} onClick={() => void openStripe("checkout")} className="primary-action w-full gap-2 px-4 py-3 text-sm disabled:opacity-60">
                  {opening === "checkout" ? "Opening checkout…" : "Subscribe to Pro · $49/month"} <ExternalLink size={16} />
                </button>}
              {billing.stripe_customer &&
                <button disabled={!!opening} onClick={() => void openStripe("portal")} className="secondary-action w-full gap-2 px-4 py-3 text-sm disabled:opacity-60">
                  {opening === "portal" ? "Opening Stripe…" : "Manage billing and invoices"} <ExternalLink size={16} />
                </button>}
              <p className="text-xs leading-relaxed text-slate-600">Stripe subscriptions renew monthly until canceled. Manage payment methods and cancellation in the Stripe portal.</p>
            </div>
          ) : (
              <p className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                <a href="mailto:shabbirmia520@gmail.com?subject=VeltrixHire%20Pro%20billing" className="font-semibold text-brand underline">Contact sales about Pro</a>
                {" "}for payment instructions or a team walkthrough.
              </p>
          )}
        </div>

        {/* Bangladesh Local Onboarding */}
        <div className="p-7 space-y-4">
          <div>
            <p className="text-xs font-medium text-emerald-700">
              Bangladesh teams (bKash / Nagad / Bank)
            </p>
            <h2 className="mt-1 font-mono tabular-nums text-2xl font-semibold text-slate-950">
              BDT 4,999{" "}
              <span className="font-sans text-sm font-normal text-slate-500">
                / month
              </span>
            </h2>
          </div>

          {submittedMsg ? (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              {submittedMsg}
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleLocalRequest(e)}
              className="space-y-3 border-t border-slate-200 pt-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Payment method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as "bkash" | "nagad" | "bank_transfer"
                    )
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-blue-700 focus:outline-none"
                >
                  <option value="bkash">bKash Merchant / Personal</option>
                  <option value="nagad">Nagad</option>
                  <option value="bank_transfer">
                    Bank Transfer (BEFTN / NPSB)
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Contact phone / WhatsApp
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+88017XXXXXXXX"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Transaction reference (optional for 14-day pilot)
                </label>
                <input
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="TrxID or Request 14-Day Pilot"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Team notes (optional)
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Hiring 2 backend engineers this month"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !billing || billing.billing_owner === false}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Request Pro activation
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
