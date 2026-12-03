"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, Loader2, Minus, Trash2, UserPlus } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { WorkspaceAuthNotice } from "@/components/ui/WorkspaceAuthNotice";
import { ApiError, apiRequest } from "@/lib/api";
import type { TeamMember, WorkspaceSettings } from "@/lib/types";

const RBAC_MATRIX = [
  {
    capability: "Publish, edit & delete role pipelines",
    owner: true,
    recruiter: true,
    reviewer: false,
  },
  {
    capability: "Transition candidate stages & bulk triage",
    owner: true,
    recruiter: true,
    reviewer: false,
  },
  {
    capability: "Inspect dossiers, transcripts & post notes",
    owner: true,
    recruiter: true,
    reviewer: true,
  },
  {
    capability: "Export CSVs & inspect workspace audit log",
    owner: true,
    recruiter: true,
    reviewer: true,
  },
  {
    capability: "Manage team roles, billing & booking URL",
    owner: true,
    recruiter: false,
    reviewer: false,
  },
];

export default function TeamSettingsPage() {
  const { pushToast } = useToast();
  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);

  const [companyName, setCompanyName] = useState("");
  const [calendlyUrl, setCalendlyUrl] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"recruiter" | "reviewer">(
    "reviewer"
  );
  const [inviting, setInviting] = useState(false);
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);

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
      pushToast(`Invited ${added.email} as ${added.role}.`, "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not send invite.",
        "error"
      );
    } finally {
      setInviting(false);
    }
  }

  async function handleRoleChange(
    memberId: string,
    role: "recruiter" | "reviewer"
  ) {
    setUpdatingMemberId(memberId);
    try {
      const updated = await apiRequest<TeamMember>(
        `/api/v1/team/members/${memberId}`,
        {
          method: "PATCH",
          auth: true,
          body: JSON.stringify({ role }),
        }
      );
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? updated : m))
      );
      pushToast(`Updated ${updated.email} to ${updated.role}.`, "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not update member role.",
        "error"
      );
    } finally {
      setUpdatingMemberId(null);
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

  const isOwner = settings?.role === "owner";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="border-b border-hairline pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Team access &amp; RBAC governance
        </h1>
        <p className="mt-1 text-sm text-ink-secondary">
          Invite recruiters or technical reviewers, manage role permissions, and
          configure automatic interview calendar booking for candidates scoring
          &ge; 80.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : !settings ? (
        <WorkspaceAuthNotice message="Sign in as an employer to view and manage workspace team settings." />
      ) : (
        <>
          <div className="grid divide-y divide-hairline rounded-lg border border-hairline bg-surface md:grid-cols-2 md:divide-x md:divide-y-0">
            {/* Workspace & Auto-Scheduling Settings */}
            <form
              onSubmit={(e) => void handleSaveSettings(e)}
              className="space-y-4 p-6"
            >
              <div className="flex items-center justify-between border-b border-hairline pb-3">
                <h2 className="text-sm font-semibold text-ink">
                  Workspace &amp; scheduling
                </h2>
                <span className="font-mono text-xs text-ink-muted">
                  Role: {settings.role}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Company name
                </label>
                <input
                  required
                  disabled={!isOwner}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none disabled:bg-surface-subtle disabled:opacity-70"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Default auto-booking calendar URL
                </label>
                <input
                  type="url"
                  disabled={!isOwner}
                  value={calendlyUrl}
                  onChange={(e) => setCalendlyUrl(e.target.value)}
                  placeholder="https://calendly.com/your-team/final-round"
                  className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none disabled:bg-surface-subtle disabled:opacity-70"
                />
                <p className="mt-1.5 text-xs text-ink-muted">
                  Candidates reaching a final composite score &ge; 80 receive
                  this booking link automatically after grading.
                </p>
              </div>

              {isOwner && (
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
                >
                  {savingSettings && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Save workspace settings
                </button>
              )}
            </form>

            {/* Team Roster */}
            <div className="space-y-4 p-6">
              <h2 className="border-b border-hairline pb-3 text-sm font-semibold text-ink">
                Team members
              </h2>

              {isOwner && (
                <form
                  onSubmit={(e) => void handleInvite(e)}
                  className="space-y-2.5 border-b border-hairline pb-4"
                >
                  <div className="grid gap-2 sm:grid-cols-[1fr_130px]">
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="teammate@company.com"
                      className="rounded-md border border-hairline-strong bg-surface px-3 py-2 text-xs text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                    />
                    <select
                      value={inviteRole}
                      onChange={(e) =>
                        setInviteRole(e.target.value as "recruiter" | "reviewer")
                      }
                      className="rounded-md border border-hairline-strong bg-surface px-2.5 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="reviewer">Reviewer</option>
                      <option value="recruiter">Recruiter</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={inviting}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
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

              <div className="divide-y divide-hairline text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium text-ink">{settings.email}</p>
                    <p className="text-ink-muted">Workspace owner</p>
                  </div>
                  <span className="font-mono text-ink-secondary">owner</span>
                </div>

                {members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{m.email}</p>
                      <p className="text-ink-muted">{m.status}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isOwner ? (
                        <>
                          <select
                            value={m.role === "owner" ? "recruiter" : m.role}
                            disabled={updatingMemberId === m.id}
                            onChange={(e) =>
                              void handleRoleChange(
                                m.id,
                                e.target.value as "recruiter" | "reviewer"
                              )
                            }
                            aria-label={`Role for ${m.email}`}
                            className="rounded border border-hairline bg-surface px-2 py-1 text-xs text-ink focus:border-brand focus:outline-none"
                          >
                            <option value="reviewer">reviewer</option>
                            <option value="recruiter">recruiter</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleRemoveMember(m.id)}
                            className="rounded p-1 text-ink-muted transition-colors hover:bg-surface-subtle hover:text-rose-700"
                            aria-label={`Remove ${m.email}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <span className="font-mono text-ink-secondary">
                          {m.role}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* RBAC Permissions Matrix */}
          <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
            <div className="border-b border-hairline px-5 py-3.5 text-sm font-semibold text-ink">
              Role-based access control matrix
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-surface-subtle/70 font-medium text-ink-muted">
                  <tr>
                    <th className="px-5 py-3">Capability</th>
                    <th className="px-4 py-3 text-center">Owner</th>
                    <th className="px-4 py-3 text-center">Recruiter</th>
                    <th className="px-4 py-3 text-center">Reviewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {RBAC_MATRIX.map((row) => (
                    <tr key={row.capability}>
                      <td className="px-5 py-3 text-ink-secondary">
                        {row.capability}
                      </td>
                      {[row.owner, row.recruiter, row.reviewer].map((allowed, i) => (
                        <td key={i} className="px-4 py-3 text-center">
                          {allowed ? (
                            <Check className="mx-auto h-4 w-4 text-emerald-700" />
                          ) : (
                            <Minus className="mx-auto h-4 w-4 text-ink-muted" />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
