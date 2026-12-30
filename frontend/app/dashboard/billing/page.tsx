"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ExternalLink, Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import { SALES_EMAIL, salesLink } from "@/lib/config";
import { sanitizeExternalUrl } from "@/lib/url";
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
  const [receipt, setReceipt] = useState<UpgradeRequestResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const pendingId = receipt?.id ?? billing?.pending_request_id;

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
  }, [attempt]);

  async function handleLocalRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !billing?.can_manage || !billing.workspace_persistent || billing.storage !== "supabase" || pendingId) return;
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
      setReceipt(res);
      setPhone("");
      setTxRef("");
      setNotes("");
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

      {loading ? (
        <Skeleton className="h-24 w-full" />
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
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm">
          Unable to load billing. Check your connection or <Link className="underline" href="/login">sign in again</Link>.
          <button type="button" className="ml-3 font-semibold underline" onClick={() => {
            setLoading(true);
            setAttempt((value) => value + 1);
          }}>Retry</button>
        </div>
      )}

      {billing && (!billing.workspace_persistent || billing.storage !== "supabase" || !billing.can_manage ||
        billing.plan_tier === "pro_monthly" || pendingId ? (
        <section role="status" className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          {!billing.workspace_persistent || billing.storage !== "supabase" ? (
            <p>This workspace uses temporary demo storage. For a paid workspace, contact sales before sharing billing details.</p>
          ) : !billing.can_manage ? (
            <p>Only your workspace owner can manage this plan.</p>
          ) : billing.plan_tier === "pro_monthly" ? (
            <p>Veltrix Pro is active. Contact support to change your plan or request a cancellation.</p>
          ) : (
            <>
              <h2 className="font-semibold text-slate-950">Activation pending</h2>
              <p>{receipt?.message ?? "Your request is awaiting payment verification. Please keep this reference for follow-up."}</p>
              <code className="block break-all">{pendingId}</code>
            </>
          )}
          <a href={salesLink("Workspace billing", pendingId ? "Request reference " + pendingId : "")}
            className="inline-flex font-semibold text-blue-700 underline underline-offset-4">{SALES_EMAIL ? "Contact the team" : "Publisher profile on GitHub"}</a>
        </section>
      ) : (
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
                Review candidate answers and scores together
              </li>
            </ul>
          </div>

          <p className="text-xs leading-5 text-slate-600">
            We verify payment before activating Pro. If you have already paid,{" "}
            <a href={salesLink("Confirm my Stripe payment")} className="text-blue-700 underline">{SALES_EMAIL ? "contact support" : "visit the publisher profile"}</a>
            {" "}instead of paying again.
          </p>
          {(() => {
            const safeStripeUrl = sanitizeExternalUrl(billing?.stripe_payment_link);
            return safeStripeUrl ? (
              <a
                href={safeStripeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800"
              >
                Continue to Stripe ($49/mo)
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : (
              <a href={salesLink("Pro billing in USD")}
                className="rounded-md bg-blue-700 px-4 py-2.5 text-center text-sm font-medium text-white hover:bg-blue-800">
                {SALES_EMAIL ? "Request payment instructions" : "Publisher profile on GitHub"}
              </a>
            );
          })()}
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

          <p className="text-xs leading-5 text-slate-600">
            Request payment instructions or share an existing transfer reference. Never include a PIN, password or card number.
          </p>
            <form
              onSubmit={(e) => void handleLocalRequest(e)}
              className="space-y-3 border-t border-slate-200 pt-4"
            >
              <div>
                <label htmlFor="method" className="block text-xs font-medium text-slate-700">
                  Payment method
                </label>
                <select id="method"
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
                <label htmlFor="phone" className="block text-xs font-medium text-slate-700">
                  Contact phone / WhatsApp
                </label>
                <input
                  id="phone"
                  type="tel"
                  autoComplete="tel"
                  minLength={6}
                  maxLength={31}
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+88017XXXXXXXX"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="reference" className="block text-xs font-medium text-slate-700">
                  Transaction reference (optional)
                </label>
                <input
                  id="reference"
                  maxLength={80}
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="Transfer ID if already paid"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="notes" className="block text-xs font-medium text-slate-700">
                  Team notes (optional)
                </label>
                <input
                  id="notes"
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Hiring 2 backend engineers this month"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Request Pro activation
              </button>
            </form>
        </div>
      </div>
      ))}
    </div>
  );
}
