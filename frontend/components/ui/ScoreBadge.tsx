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
      ? "border-positive-line bg-positive-tint text-positive"
      : score >= 60
      ? "border-warning-line bg-warning-tint text-warning"
      : "border-danger-line bg-danger-tint text-danger";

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
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-danger whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        Review ({tabSwitches} tab, {pasteBursts} paste)
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-positive whitespace-nowrap">
      <Check className="h-3.5 w-3.5 shrink-0" />
      Clean session
    </span>
  );
}

export function StageBadge({ stage }: { stage: ApplicationStage }) {
  const styles: Record<ApplicationStage, string> = {
    Shortlisted: "border-positive-line bg-positive-tint text-positive",
    Completed: "border-brand/30 bg-brand-tint text-brand-hover",
    Testing: "border-warning-line bg-warning-tint text-warning",
    Applied: "border-hairline bg-surface-subtle text-ink-secondary",
    Rejected: "border-danger-line bg-danger-tint text-danger",
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[stage]}`}
    >
      {stage}
    </span>
  );
}
