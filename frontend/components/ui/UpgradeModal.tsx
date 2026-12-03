"use client";

import Link from "next/link";
import { X } from "lucide-react";

interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  reason: string;
}

export function UpgradeModal({ open, onClose, reason }: UpgradeModalProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-lg border border-hairline bg-surface p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-brand">Plan limit reached</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-ink">
              Upgrade to Veltrix Pro
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
          {reason}
        </p>

        <ul className="mt-5 space-y-2 border-t border-hairline pt-4 text-xs text-ink-secondary">
          <li className="font-medium text-ink">Veltrix Pro includes:</li>
          <li>Unlimited active job pipelines and candidate portals</li>
          <li>Unlimited resume parsing and technical assessments</li>
          <li>$49/month global checkout or BDT 4,999/month local billing</li>
        </ul>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-hairline bg-surface px-4 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            Not now
          </button>
          <Link
            href="/dashboard/billing"
            onClick={onClose}
            className="rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
          >
            View upgrade options
          </Link>
        </div>
      </div>
    </div>
  );
}
