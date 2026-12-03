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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-blue-700">Plan limit reached</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-slate-950">
              Upgrade to Veltrix Pro
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-600">{reason}</p>

        <ul className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-600 space-y-2">
          <li className="font-medium text-slate-900">Veltrix Pro includes:</li>
          <li>Unlimited active job pipelines and candidate portals</li>
          <li>Unlimited resume parsing and technical assessments</li>
          <li>$49/month global checkout or BDT 4,999/month local billing</li>
        </ul>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Not now
          </button>
          <Link
            href="/dashboard/billing"
            onClick={onClose}
            className="rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
          >
            View upgrade options
          </Link>
        </div>
      </div>
    </div>
  );
}
