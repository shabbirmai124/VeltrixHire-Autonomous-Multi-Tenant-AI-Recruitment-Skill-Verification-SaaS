import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { DashboardWorkspace } from "@/components/DashboardWorkspace";
import { APP_NAME, isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";

async function DashboardContent() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="space-y-4 rounded-lg border border-hairline bg-surface p-8">
        <div className="flex items-center gap-2.5 text-amber-700">
          <AlertCircle className="h-5 w-5" />
          <span className="text-xs font-medium">Authentication setup</span>
        </div>
        <h1 className="font-display text-2xl font-bold text-ink">
          Welcome to {APP_NAME}
        </h1>
        <p className="max-w-xl text-sm leading-relaxed text-ink-secondary">
          Add{" "}
          <code className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-xs text-ink">
            NEXT_PUBLIC_SUPABASE_URL
          </code>{" "}
          and{" "}
          <code className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-xs text-ink">
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
          </code>{" "}
          to sign in as an employer, or explore the seeded interactive demo immediately.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/demo"
            className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
          >
            Open interactive demo
          </Link>
          <Link
            href="/signup"
            className="rounded-md border border-hairline-strong bg-surface px-4 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            Employer sign up
          </Link>
        </div>
      </div>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: employer } = await supabase
    .from("employers")
    .select("company_name")
    .eq("id", user.id)
    .maybeSingle();

  const companyName =
    employer?.company_name?.trim() ||
    (typeof user.user_metadata?.company_name === "string" &&
    user.user_metadata.company_name.trim()
      ? user.user_metadata.company_name
      : "Your Workspace");

  return (
    <DashboardWorkspace
      userEmail={user.email ?? ""}
      initialCompanyName={companyName}
    />
  );
}

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to overview
      </Link>

      <Suspense
        fallback={
          <div className="rounded-lg border border-hairline bg-surface p-8 text-sm text-ink-muted">
            Loading employer workspace...
          </div>
        }
      >
        <DashboardContent />
      </Suspense>
    </div>
  );
}
