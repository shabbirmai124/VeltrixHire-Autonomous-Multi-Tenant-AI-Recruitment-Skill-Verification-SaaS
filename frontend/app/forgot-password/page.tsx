"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleResetRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!isSupabaseConfigured()) {
      setError(
        "Email password recovery requires Supabase Auth configuration. In local preview mode, sign up or use the seeded Demo Workspace on the Sign In page."
      );
      return;
    }

    setLoading(true);
    try {
      const rateLimitCheck = await fetch("/api/auth/local", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        body: JSON.stringify({ action: "password_reset" }),
      });
      if (!rateLimitCheck.ok) {
        const limitPayload = (await rateLimitCheck.json().catch(() => ({}))) as {
          detail?: string;
        };
        setError(
          limitPayload.detail ??
            "Too many password reset attempts. Please try again later."
        );
        return;
      }

      const supabase = createClient();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo: `${window.location.origin}/reset-password`,
        }
      );
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send reset link."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6 py-6">
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to sign in
      </Link>

      <div className="rounded-lg border border-hairline bg-surface p-8">
        <h1 className="font-display text-2xl font-bold text-ink">
          Reset password
        </h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Enter your employer email address to receive a password reset link.
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-tint p-3 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            <span>{error}</span>
          </div>
        )}

        {sent ? (
          <div className="mt-5 flex items-start gap-2.5 rounded-md border border-positive-line bg-positive-tint p-4 text-sm text-positive">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive" />
            <span>
              Reset instructions sent to <strong>{email}</strong>. Check your
              inbox.
            </span>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleResetRequest(e)}
            className="mt-5 space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-ink-secondary">
                Work email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founder@company.com"
                className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-on-brand hover:bg-brand-hover disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Send reset link
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
