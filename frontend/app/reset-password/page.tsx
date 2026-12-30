"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpdatePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!isSupabaseConfigured()) {
      setError(
        "Password reset links require Supabase Auth configuration. Return to Sign In for local workspace access."
      );
      return;
    }
    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({
        password,
      });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      pushToast("Password updated. Redirecting to workspace.", "success");
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update password."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <div className="rounded-lg border border-hairline bg-surface p-8">
        <h1 className="font-display text-2xl font-bold text-ink">
          Choose new password
        </h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Set a new password (minimum 6 characters) for your employer workspace.
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-danger-line bg-danger-tint p-3 text-xs text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            <span>{error}</span>
          </div>
        )}

        <form
          onSubmit={(e) => void handleUpdatePassword(e)}
          className="mt-5 space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              New password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-medium text-on-brand hover:bg-brand-hover disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Update password
          </button>
        </form>
      </div>
    </div>
  );
}
