"use client";

import Link from "next/link";
import { Sparkles, X } from "lucide-react";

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
            <Sparkles className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 className="mt-4 text-xl font-bold text-white">
          Upgrade to Veltrix Pro
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{reason}</p>

        <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-300 space-y-1.5">
          <p className="font-semibold text-white">Veltrix Pro Includes:</p>
          <p>• Unlimited active job pipelines &amp; shareable portals</p>
          <p>• Unlimited hybrid pgvector + Gemini candidate screenings</p>
          <p>• $49/mo Global (Stripe) or BDT 4,999/mo Local (bKash/Bank)</p>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Not Now
          </button>
          <Link
            href="/dashboard/billing"
            onClick={onClose}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            View Upgrade Options
          </Link>
        </div>
      </div>
    </div>
  );
}
