import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DashboardWorkspace } from "@/components/DashboardWorkspace";
import { WorkspaceAuthNotice } from "@/components/ui/WorkspaceAuthNotice";
import { isSupabaseConfigured } from "@/lib/config";
import {
  LOCAL_SESSION_COOKIE,
  verifyLocalSessionToken,
} from "@/lib/server/local-auth";
import { createClient } from "@/lib/supabase/server";

async function DashboardContent() {
  if (!isSupabaseConfigured()) {
    const cookieStore = await cookies();
    const token = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
    const session = verifyLocalSessionToken(token);

    if (!session) {
      return (
        <WorkspaceAuthNotice message="Sign in with your local employer account or launch the seeded Acme Cloud Systems workspace from the Sign In page." />
      );
    }

    return (
      <DashboardWorkspace
        userEmail={session.email}
        initialCompanyName={session.company_name}
      />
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
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to overview
      </Link>

      <Suspense
        fallback={
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading employer workspace...
          </div>
        }
      >
        <DashboardContent />
      </Suspense>
    </div>
  );
}
