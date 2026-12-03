import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DashboardWorkspace } from "@/components/DashboardWorkspace";
import { isSupabaseConfigured } from "@/lib/config";
import {
  LOCAL_SESSION_COOKIE,
  verifyLocalSessionToken,
} from "@/lib/server/local-auth";
import { getMemoryStore } from "@/lib/server/store";
import { createClient } from "@/lib/supabase/server";

async function DashboardContent() {
  if (!isSupabaseConfigured()) {
    const cookieStore = await cookies();
    const token = cookieStore.get(LOCAL_SESSION_COOKIE)?.value;
    const session = verifyLocalSessionToken(token);
    if (!session) {
      redirect("/login");
    }

    const employer = getMemoryStore().employers.get(session.employer_id);
    const companyName = employer?.company_name ?? session.company_name;

    return (
      <DashboardWorkspace
        userEmail={session.email}
        initialCompanyName={companyName}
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
