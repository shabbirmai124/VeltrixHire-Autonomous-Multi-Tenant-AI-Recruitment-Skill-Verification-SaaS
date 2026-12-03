"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  Loader2,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import type { TeamMember, WorkspaceSettings } from "@/lib/types";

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
            : "Sign in to manage workspace team & RBAC settings.",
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
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Workspace
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">
          Team RBAC &amp; Auto-Interview Settings
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Invite recruiters or technical reviewers and configure automatic calendar
          booking for candidates scoring &ge; 80.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : !settings ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200">
          Sign in as an employer to view and manage workspace settings.
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Workspace & Auto-Calendly Settings */}
          <form
            onSubmit={(e) => void handleSaveSettings(e)}
            className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Calendar className="h-4 w-4 text-indigo-400" />
                Workspace &amp; Auto-Scheduling
              </div>
              <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 font-mono text-[11px] text-indigo-300">
                Role: {settings.role}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Company Name
              </label>
              <input
                required
                disabled={!isOwner}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Default Auto-Booking Calendly / Cal.com URL
              </label>
              <input
                type="url"
                disabled={!isOwner}
                value={calendlyUrl}
                onChange={(e) => setCalendlyUrl(e.target.value)}
                placeholder="https://calendly.com/your-team/final-round"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 disabled:opacity-60"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Candidates reaching a final composite score &ge; 80 automatically
                receive this booking link after assessment grading.
              </p>
            </div>

            {isOwner && (
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {savingSettings && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Workspace Settings
              </button>
            )}
          </form>

          {/* RBAC Team Roster */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Workspace RBAC Members
            </div>

            {isOwner && (
              <form
                onSubmit={(e) => void handleInvite(e)}
                className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
              >
                <div className="grid gap-2 sm:grid-cols-[1fr_130px]">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500"
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) =>
                      setInviteRole(e.target.value as "recruiter" | "reviewer")
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="reviewer">Reviewer</option>
                    <option value="recruiter">Recruiter</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={inviting}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  {inviting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  Invite Teammate
                </button>
              </form>
            )}

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5">
                <div>
                  <p className="font-medium text-white">{settings.email}</p>
                  <p className="text-[11px] text-slate-400">Workspace Owner</p>
                </div>
                <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] text-indigo-300">
                  owner
                </span>
              </div>

              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5"
                >
                  <div>
                    <p className="font-medium text-white">{m.email}</p>
                    <p className="text-[11px] text-slate-400">
                      {m.role} · {m.status}
                    </p>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveMember(m.id)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                      aria-label={`Remove ${m.email}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
