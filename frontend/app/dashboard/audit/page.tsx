"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileClock, Search } from "lucide-react";
import { LeaderboardSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { WorkspaceAuthNotice } from "@/components/ui/WorkspaceAuthNotice";
import { ApiError, apiRequest, downloadAuthenticatedCsv } from "@/lib/api";
import type { AuditLogItem } from "@/lib/types";

const ENTITY_FILTERS = [
  { label: "All activity", value: "all" },
  { label: "Role pipelines", value: "job" },
  { label: "Candidates", value: "application" },
  { label: "Team & RBAC", value: "team_member" },
  { label: "Workspace", value: "workspace" },
  { label: "Billing", value: "billing" },
];

export default function AuditLogPage() {
  const { pushToast } = useToast();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    const qs = category === "all" ? "" : `?action=${encodeURIComponent(category)}`;
    apiRequest<AuditLogItem[]>(`/api/v1/audit-logs${qs}`, { auth: true })
      .then((rows) => {
        if (active) {
          setLogs(rows);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.detail
              : "Sign in as an employer to inspect workspace audit logs."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [category]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.summary.toLowerCase().includes(q) ||
        l.actor_email.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q)
    );
  }, [logs, search]);

  async function handleExport() {
    try {
      await downloadAuthenticatedCsv(
        "/api/v1/audit-logs/export.csv",
        "veltrixhire-audit-log.csv"
      );
      pushToast("Audit log exported to CSV.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not export audit CSV.",
        "error"
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Workspace audit log
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Immutable chronological trail of role changes, candidate stage
            transitions, reviewer notes, and access control updates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExport()}
          className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          Export audit CSV
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {ENTITY_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => {
                setLoading(true);
                setCategory(f.value);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                category === f.value
                  ? "bg-brand text-on-brand"
                  : "border border-hairline bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px] flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-ink-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter actor or event..."
            className="w-full rounded-md border border-hairline bg-surface py-1.5 pl-8 pr-3 text-xs text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
          />
        </div>
      </div>

      {loading ? (
        <LeaderboardSkeleton />
      ) : error ? (
        <WorkspaceAuthNotice message={error} />
      ) : filteredLogs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-hairline-strong bg-surface p-12 text-center">
          <FileClock className="mx-auto h-8 w-8 text-ink-muted" />
          <h2 className="mt-4 font-display text-lg font-semibold text-ink">
            No audit entries recorded
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Actions taken across jobs, candidate stages, notes, and team access
            appear here in real time.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline bg-surface-subtle/70 font-medium text-ink-muted">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {filteredLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-surface-subtle/40">
                    <td className="whitespace-nowrap px-5 py-3 font-mono tabular-nums text-ink-muted">
                      {new Date(entry.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{entry.actor_email}</p>
                      <p className="font-mono text-[11px] text-ink-muted">
                        {entry.actor_role}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-ink-secondary">
                      {entry.action}
                    </td>
                    <td className="px-4 py-3 text-ink-secondary">
                      {entry.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
