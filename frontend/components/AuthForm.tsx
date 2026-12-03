"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/config";

interface AuthFormProps {
  mode: "login" | "signup";
  supabaseConfigured: boolean;
}

export function AuthForm({ mode, supabaseConfigured }: AuthFormProps) {
  const router = useRouter();
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const isSignup = mode === "signup";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    setLoading(true);
    try {
      if (!supabaseConfigured) {
        const res = await fetch("/api/auth/local", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          credentials: "same-origin",
          body: JSON.stringify({
            action: isSignup ? "signup" : "login",
            companyName: companyName.trim() || "My Company",
            email: email.trim(),
            password,
          }),
        });
        const payload = (await res.json()) as { detail?: string };
        if (!res.ok) {
          setErrorMessage(payload.detail ?? "Authentication request failed.");
          return;
        }
        router.push("/dashboard");
        router.refresh();
        return;
      }

      const supabase = createClient();

      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              company_name: companyName.trim() || "My Company",
            },
          },
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        if (data.session) {
          router.push("/dashboard");
          router.refresh();
          return;
        }

        setSuccessMessage(
          "Account created. Check your email for the confirmation link, then sign in."
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          setErrorMessage(error.message);
          return;
        }

        router.push("/dashboard");
        router.refresh();
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Authentication request failed."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoSignIn() {
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/local", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "same-origin",
        body: JSON.stringify({ action: "demo" }),
      });
      const payload = (await res.json()) as { detail?: string };
      if (!res.ok) {
        setErrorMessage(payload.detail ?? "Could not open sample workspace.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not open sample workspace."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-lg border border-hairline bg-surface p-8">
      <h1 className="font-display text-2xl font-bold text-ink">
        {isSignup ? "Create employer account" : `Sign in to ${APP_NAME}`}
      </h1>
      <p className="mt-1.5 text-sm text-ink-secondary">
        {isSignup
          ? "Start your Free Pilot workspace and publish skill-verified roles."
          : "Access your hiring pipelines and ranked candidate leaderboards."}
      </p>

      {errorMessage && (
        <div className="mt-5 flex items-start gap-2.5 rounded-md border border-rose-200 bg-rose-50 p-3.5 text-xs leading-relaxed text-rose-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div className="mt-5 flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
          <span>{successMessage}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
        {isSignup && (
          <div>
            <label
              htmlFor="companyName"
              className="block text-xs font-medium text-ink-secondary"
            >
              Company name
            </label>
            <input
              id="companyName"
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Acme Labs"
              className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="email"
            className="block text-xs font-medium text-ink-secondary"
          >
            Work email
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="founder@company.com"
            className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="block text-xs font-medium text-ink-secondary"
          >
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={6}
            autoComplete={isSignup ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSignup ? "Create employer account" : "Sign in"}
        </button>
      </form>

      {!supabaseConfigured && !isSignup && (
        <div className="mt-4 space-y-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleDemoSignIn()}
            className="flex w-full items-center justify-center rounded-md border border-hairline-strong bg-surface px-4 py-2.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
          >
            Enter sample employer workspace (Acme Cloud)
          </button>
          <p className="text-center font-mono text-[11px] text-ink-muted">
            Sample account: talent@acmecloud.dev
          </p>
        </div>
      )}

      <div className="mt-6 space-y-2 border-t border-hairline pt-5 text-center text-sm text-ink-secondary">
        <p>
          {isSignup
            ? "Already have an employer account? "
            : `New to ${APP_NAME}? `}
          <Link
            href={isSignup ? "/login" : "/signup"}
            className="font-medium text-brand hover:underline underline-offset-4"
          >
            {isSignup ? "Sign in" : "Create an account"}
          </Link>
        </p>
        {!isSignup && (
          <p>
            <Link
              href="/forgot-password"
              className="text-xs text-ink-muted hover:text-ink hover:underline underline-offset-4"
            >
              Forgot your password?
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
