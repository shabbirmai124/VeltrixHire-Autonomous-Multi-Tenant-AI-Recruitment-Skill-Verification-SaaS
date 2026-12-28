"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Loader2, Trash2, UserPlus } from "lucide-react";
import { WorkspaceInvitations } from "@/components/WorkspaceInvitations";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import {
  ApiError,
  apiRequest,
  clearLegacyLocalTokenStorage,
} from "@/lib/api";
import { isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";
import type { TeamMember, WorkspaceSettings } from "@/lib/types";

export default function TeamSettingsPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteWorkspace, setConfirmDeleteWorkspace] = useState(false);
  const [deletingWorkspace, setDeletingWorkspace] = useState(false);

  const [companyName, setCompanyName] = useState("");
  const [calendlyUrl, setCalendlyUrl] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"recruiter" | "reviewer">(
    "reviewer"
  );
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<WorkspaceSettings>("/api/v1/team/settings", { auth: true }),
      apiRequest<TeamMember[]>("/api/v1/team/members", { auth: true }),
    ])
      .then(([ws, roster]) => {
        if (!active) return;
        setSettings(ws);
        setCompanyName(ws.company_name);
        setCalendlyUrl(ws.calendly_url ?? "");
        setMembers(roster);
      })
      .catch((err) => {
        if (!active) return;
        pushToast(
          err instanceof ApiError
            ? err.detail
            : "Sign in to manage workspace team settings.",
          "error"
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [pushToast]);

  async function handleSaveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const updated = await apiRequest<WorkspaceSettings>(
        "/api/v1/team/settings",
        {
          method: "PATCH",
          auth: true,
          body: JSON.stringify({
            company_name: companyName.trim(),
            calendly_url: calendlyUrl.trim() || null,
          }),
        }
      );
      setSettings(updated);
      pushToast("Workspace settings saved.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not save settings.",
        "error"
      );
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setInviting(true);
    try {
      const added = await apiRequest<TeamMember>("/api/v1/team/invite", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: inviteRole,
        }),
      });
      setMembers((prev) => [...prev, added]);
      setInviteEmail("");
      pushToast(`Added ${added.email} to the roster as ${added.role}.`, "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not send invite.",
        "error"
      );
    } finally {
      setInviting(false);
    }
  }

  async function handleUpdateMemberRole(
    id: string,
    role: "recruiter" | "reviewer"
  ) {
    try {
      const updated = await apiRequest<TeamMember>(
        `/api/v1/team/members/${id}`,
        {
          method: "PATCH",
          auth: true,
          body: JSON.stringify({ role }),
        }
      );
      setMembers((prev) => prev.map((m) => (m.id === id ? updated : m)));
      pushToast(`Updated ${updated.email} to ${updated.role}.`, "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not update member role.",
        "error"
      );
    }
  }

  async function handleRemoveMember(id: string) {
    try {
      await apiRequest(`/api/v1/team/members/${id}`, {
        method: "DELETE",
        auth: true,
      });
      setMembers((prev) => prev.filter((m) => m.id !== id));
      pushToast("Team member removed.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not remove member.",
        "error"
      );
    }
  }

  async function handleDeleteWorkspace() {
    setDeletingWorkspace(true);
    try {
      await apiRequest("/api/v1/account", {
        method: "DELETE",
        auth: true,
      });
      clearLegacyLocalTokenStorage();
      if (isSupabaseConfigured()) {
        const supabase = createClient();
        await supabase.auth.signOut().catch(() => undefined);
      }
      pushToast("Workspace and personal data deleted.", "success");
      router.push("/signup");
      router.refresh();
    } catch (err) {
      pushToast(
        err instanceof ApiError
          ? err.detail
          : "Could not delete workspace.",
        "error"
      );
      setDeletingWorkspace(false);
    }
  }

  const isOwner = settings?.role === "owner";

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
          Team access &amp; scheduling
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Invite recruiters or technical reviewers and configure automatic
          interview calendar booking for candidates scoring &ge; 80.
        </p>
      </div>

      {settings && isSupabaseConfigured() && <WorkspaceInvitations workspace={settings} />}

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : !settings ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          Sign in as an employer to view and manage workspace settings.
        </div>
      ) : (
        <div className="grid divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white md:grid-cols-2 md:divide-x md:divide-y-0">
          {/* Workspace & Auto-Scheduling Settings */}
          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            className="p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-sm font-semibold text-slate-950">
                Workspace &amp; scheduling
              </h2>
              <span className="font-mono text-xs text-slate-500">
                Role: {settings.role}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Company name
              </label>
              <input
                required
                disabled={!isOwner}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-blue-700 focus:outline-none disabled:bg-slate-50 disabled:opacity-70"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Default auto-booking calendar URL
              </label>
              <input
                type="url"
                disabled={!isOwner}
                value={calendlyUrl}
                onChange={(e) => setCalendlyUrl(e.target.value)}
                placeholder="https://calendly.com/your-team/final-round"
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none disabled:bg-slate-50 disabled:opacity-70"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                Candidates reaching a final composite score &ge; 80 receive this
                booking link automatically after grading.
              </p>
            </div>

            {isOwner && (
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60"
              >
                {savingSettings && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                Save workspace settings
              </button>
            )}
          </form>

          {/* Team Roster */}
          <div className="p-6 space-y-4">
            <h2 className="border-b border-slate-200 pb-3 text-sm font-semibold text-slate-950">
              Team members
            </h2>
            {isOwner && (
              <p className="text-xs leading-relaxed text-slate-600">
                {isSupabaseConfigured()
                  ? "Invitations appear here for teammates signed in with the verified email you enter. No email is sent."
                  : "Local preview saves this roster in memory. Joining a team requires Supabase."}
              </p>
            )}

            {isOwner && (
              <form
                onSubmit={(e) => void handleInvite(e)}
                className="space-y-2.5 border-b border-slate-200 pb-4"
              >
                <div className="grid gap-2 sm:grid-cols-[1fr_130px]">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as "recruiter" | "reviewer")
                    }
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-blue-700 focus:outline-none"
                  >
                    <option value="reviewer">Reviewer</option>
                    <option value="recruiter">Recruiter</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={inviting}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                >
                  {inviting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  Invite teammate
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-200 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium text-slate-950">{settings.email}</p>
                  <p className="text-slate-500">Workspace owner</p>
                </div>
                <span className="font-mono text-slate-600">owner</span>
              </div>

              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-950">{m.email}</p>
                    <p className="text-slate-500">
                      {m.role} · {m.status}
                    </p>
                  </div>
                  {isOwner && (
                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={m.role === "recruiter" ? "recruiter" : "reviewer"}
                        aria-label={`Role for ${m.email}`}
                        onChange={(e) =>
                          void handleUpdateMemberRole(
                            m.id,
                            e.target.value as "recruiter" | "reviewer"
                          )
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:border-blue-700 focus:outline-none"
                      >
                        <option value="reviewer">Reviewer</option>
                        <option value="recruiter">Recruiter</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(m.id)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-700"
                        aria-label={`Remove ${m.email}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {settings && isOwner && settings.can_delete_account === false && (
        <p className="text-sm text-slate-600">
          Contact your administrator to delete this cloud workspace and its associated records.
        </p>
      )}
      {settings && isOwner && settings.can_delete_account !== false && (
        <section className="rounded-lg border border-rose-200 bg-rose-50/50 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-rose-950">
                <AlertTriangle className="h-4 w-4 text-rose-700" />
                Delete workspace &amp; personal data
              </div>
              <p className="text-xs leading-relaxed text-rose-900">
                Permanently deletes this employer workspace, account
                credentials, published jobs, candidate applications, assessment
                records, and uploaded resumes.
              </p>
            </div>

            {!confirmDeleteWorkspace ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteWorkspace(true)}
                className="inline-flex shrink-0 items-center justify-center rounded-md border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Delete workspace
              </button>
            ) : (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={deletingWorkspace}
                  onClick={() => setConfirmDeleteWorkspace(false)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingWorkspace}
                  onClick={() => void handleDeleteWorkspace()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                >
                  {deletingWorkspace && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Confirm permanent delete
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
