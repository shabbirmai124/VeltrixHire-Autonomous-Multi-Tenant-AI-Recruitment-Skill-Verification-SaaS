"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { clearLegacyLocalTokenStorage } from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/config";

interface AuthFormProps {
  mode: "login" | "signup";
  supabaseConfigured: boolean;
}

export function AuthForm({ mode, supabaseConfigured }: AuthFormProps) {
  const router = useRouter();
  const inFlightRef = useRef(false);
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const isSignup = mode === "signup";

  async function handleDemoWorkspaceLogin() {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setErrorMessage(null);
    setErrorStatus(null);
    setSuccessMessage(null);
    setLoading(true);
    let navigating = false;
    try {
      const response = await fetch("/api/auth/local", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        body: JSON.stringify({ action: "demo" }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        detail?: string;
        token?: string;
      };
      if (!response.ok) {
        setErrorStatus(response.status);
        setErrorMessage(
          payload.detail ?? "Could not launch demo workspace session."
        );
        return;
      }
      clearLegacyLocalTokenStorage();
      navigating = true;
      setSuccessMessage("Demo session ready — opening workspace...");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not launch demo workspace session."
      );
    } finally {
      if (!navigating) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setErrorMessage(null);
    setErrorStatus(null);
    setSuccessMessage(null);

    setLoading(true);
    let navigating = false;
    try {
      if (!supabaseConfigured) {
        const response = await fetch("/api/auth/local", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({
            action: isSignup ? "signup" : "login",
            email: email.trim(),
            password,
            companyName: companyName.trim() || undefined,
          }),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          detail?: string;
          token?: string;
        };
        if (!response.ok) {
          setErrorStatus(response.status);
          setErrorMessage(payload.detail ?? "Authentication request failed.");
          return;
        }
        clearLegacyLocalTokenStorage();
        navigating = true;
        setSuccessMessage(
          isSignup
            ? "Account created — opening your workspace..."
            : "Signed in — opening your workspace..."
        );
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
          navigating = true;
          setSuccessMessage("Account created — opening your workspace...");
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

        navigating = true;
        setSuccessMessage("Signed in — opening your workspace...");
        router.push("/dashboard");
        router.refresh();
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Authentication request failed."
      );
    } finally {
      if (!navigating) {
        inFlightRef.current = false;
        setLoading(false);
      }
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

      {!supabaseConfigured && !isSignup && (
        <div className="mt-5 space-y-3 rounded-md border border-brand/30 bg-brand-tint/70 p-3.5 text-xs leading-relaxed text-ink">
          <p>
            Local workspace authentication is active (HTTP-only signed session).
            Sign in below or launch the seeded Acme Cloud Systems demo workspace
            immediately.
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleDemoWorkspaceLogin()}
            className="inline-flex w-full items-center justify-center rounded-md border border-brand bg-surface px-3 py-2 text-xs font-semibold text-brand transition-colors hover:bg-brand-tint disabled:opacity-60"
          >
            Enter Seeded Demo Workspace (Acme Cloud Systems)
          </button>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-md border border-danger-line bg-danger-tint p-3.5 text-xs leading-relaxed text-danger"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
          <div className="space-y-1">
            <p>{errorMessage}</p>
            {isSignup && errorStatus === 409 && (
              <Link
                href="/login"
                className="inline-block font-semibold text-danger underline underline-offset-4 hover:text-danger"
              >
                Go to Sign in →
              </Link>
            )}
          </div>
        </div>
      )}

      {successMessage && (
        <div className="mt-5 flex items-start gap-2.5 rounded-md border border-positive-line bg-positive-tint p-3.5 text-xs leading-relaxed text-positive">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive" />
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
          className="flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSignup ? "Create employer account" : "Sign in"}
        </button>
      </form>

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
