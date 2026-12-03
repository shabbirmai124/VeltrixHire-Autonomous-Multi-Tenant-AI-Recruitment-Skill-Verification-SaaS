import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { ApplicationStage } from "@/lib/types";

export function ScoreBadge({
  score,
  suffix = "/100",
}: {
  score: number;
  suffix?: string;
}) {
  const tone =
    score >= 80
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
      : score >= 60
      ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
      : "border-rose-500/30 bg-rose-500/10 text-rose-300";

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${tone}`}
    >
      {score.toFixed(1)}
      {suffix}
    </span>
  );
}

export function IntegrityBadge({
  tabSwitches,
  pasteBursts,
  overtimeFlagged = false,
}: {
  tabSwitches: number;
  pasteBursts: number;
  overtimeFlagged?: boolean;
}) {
  const flagged = tabSwitches >= 2 || pasteBursts > 0 || overtimeFlagged;

  if (flagged) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-xs font-medium text-rose-300">
        <ShieldAlert className="h-3.5 w-3.5" />
        Review Advised ({tabSwitches} tab, {pasteBursts} paste)
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-300">
      <ShieldCheck className="h-3.5 w-3.5" />
      High Integrity
    </span>
  );
}

export function StageBadge({ stage }: { stage: ApplicationStage }) {
  const styles: Record<ApplicationStage, string> = {
    Shortlisted: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    Completed: "border-indigo-500/30 bg-indigo-500/10 text-indigo-300",
    Testing: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    Applied: "border-slate-700 bg-slate-800/80 text-slate-300",
    Rejected: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${styles[stage]}`}
    >
      {stage}
    </span>
  );
}
