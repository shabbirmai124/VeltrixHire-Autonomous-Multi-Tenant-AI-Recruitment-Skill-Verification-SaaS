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
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to workspace
      </Link>

      <div className="border-b border-hairline pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Plans &amp; billing
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Start on Free Pilot or unlock unlimited active pipelines and automated
          screenings with Veltrix Pro.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-24 w-full" />
      ) : billing ? (
        <div className="rounded-lg border border-hairline bg-surface p-6">
          <p className="text-xs font-medium text-ink-muted">
            Current workspace usage · {billing.company_name}
          </p>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs text-ink-muted">Active plan</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-ink">
                {billing.plan_tier === "pro_monthly"
                  ? "Veltrix Pro (Unlimited)"
                  : "Free Pilot"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Active jobs</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-ink">
                {billing.active_jobs_count} /{" "}
                {billing.max_active_jobs ?? "Unlimited"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Screenings used</dt>
              <dd className="mt-0.5 font-mono tabular-nums font-semibold text-ink">
                {billing.screenings_used} /{" "}
                {billing.max_screenings ?? "Unlimited"}
              </dd>
            </div>
          </dl>
        </div>
      ) : null}

      <div className="grid divide-y divide-hairline rounded-lg border border-hairline bg-surface md:grid-cols-2 md:divide-x md:divide-y-0">
        {/* Global Stripe */}
        <div className="flex flex-col justify-between space-y-6 p-7">
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-brand">
                Global checkout (Stripe)
              </p>
              <h2 className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
                $49{" "}
                <span className="font-sans text-sm font-normal text-ink-muted">
                  / month
                </span>
              </h2>
            </div>

            <ul className="space-y-2.5 border-t border-hairline pt-4 text-sm text-ink-secondary">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-brand" />
                Unlimited active job pipelines
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-brand" />
                Unlimited semantic vector &amp; rubric screenings
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-brand" />
                Priority evaluation &amp; signed PDF downloads
              </li>
            </ul>
          </div>

          {billing?.stripe_payment_link ? (
            <a
              href={billing.stripe_payment_link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
            >
              Checkout via Stripe ($49/mo)
              <ExternalLink className="h-4 w-4" />
            </a>
          ) : (
            <p className="rounded-md border border-hairline bg-surface-subtle p-3.5 text-xs text-ink-secondary">
              Configure{" "}
              <code className="font-mono text-ink">STRIPE_PAYMENT_LINK</code>{" "}
              in your environment to enable direct Stripe checkout, or submit a
              local activation request on the right.
            </p>
          )}
        </div>

        {/* Bangladesh Local Onboarding */}
        <div className="space-y-4 p-7">
          <div>
            <p className="text-xs font-medium text-emerald-700">
              Bangladesh teams (bKash / Nagad / Bank)
            </p>
            <h2 className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
              BDT 4,999{" "}
              <span className="font-sans text-sm font-normal text-ink-muted">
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
              className="space-y-3 border-t border-hairline pt-4"
            >
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Payment method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as "bkash" | "nagad" | "bank_transfer"
                    )
                  }
                  className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                >
                  <option value="bkash">bKash Merchant / Personal</option>
                  <option value="nagad">Nagad</option>
                  <option value="bank_transfer">
                    Bank Transfer (BEFTN / NPSB)
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Contact phone / WhatsApp
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+88017XXXXXXXX"
                  className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Transaction reference (optional for 14-day pilot)
                </label>
                <input
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="TrxID or Request 14-Day Pilot"
                  className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Team notes (optional)
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Hiring 2 backend engineers this month"
                  className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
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
