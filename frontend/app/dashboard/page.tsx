import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { DashboardWorkspace } from "@/components/DashboardWorkspace";
import { APP_NAME, isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";

async function DashboardContent() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 space-y-4">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
          <AlertCircle className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-bold text-white">Welcome to {APP_NAME}</h1>
        <p className="max-w-xl text-sm leading-relaxed text-slate-300">
          Add{" "}
          <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-indigo-300">
            NEXT_PUBLIC_SUPABASE_URL
          </code>{" "}
          and{" "}
          <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-indigo-300">
            NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
          </code>{" "}
          in{" "}
          <code className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-indigo-300">
            frontend/.env.local
          </code>{" "}
          to sign in as an employer, or explore the read-only live demo immediately.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/demo"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            Open Interactive Demo
          </Link>
          <Link
            href="/signup"
            className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-700"
          >
            Preview Employer Sign-Up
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
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to overview
      </Link>

      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-sm text-slate-400">
            Loading employer workspace...
          </div>
        }
      >
        <DashboardContent />
      </Suspense>
    </div>
  );
}
