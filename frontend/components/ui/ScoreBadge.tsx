import { AlertTriangle, Check } from "lucide-react";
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
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : score >= 60
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : "border-rose-200 bg-rose-50 text-rose-800";

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono tabular-nums text-xs font-medium ${tone}`}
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
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        Review ({tabSwitches} tab, {pasteBursts} paste)
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
      <Check className="h-3.5 w-3.5 shrink-0" />
      Clean session
    </span>
  );
}

export function StageBadge({ stage }: { stage: ApplicationStage }) {
  const styles: Record<ApplicationStage, string> = {
    Shortlisted: "border-emerald-200 bg-emerald-50 text-emerald-800",
    Completed: "border-brand/25 bg-brand-tint text-brand",
    Testing: "border-amber-200 bg-amber-50 text-amber-800",
    Applied: "border-hairline bg-surface-subtle text-ink-secondary",
    Rejected: "border-rose-200 bg-rose-50 text-rose-800",
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[stage]}`}
    >
      {stage}
    </span>
  );
}
