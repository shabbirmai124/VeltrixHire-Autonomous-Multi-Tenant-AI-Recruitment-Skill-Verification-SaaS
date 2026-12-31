"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

interface SlideOverDrawerProps {
  open: boolean;
  wide?: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function SlideOverDrawer({
  open, wide,
  onClose,
  title,
  subtitle,
  children,
}: SlideOverDrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  if (!open) return null;
  return (
    <dialog ref={ref} aria-label={title} onCancel={onClose}
      className="fixed inset-0 h-dvh max-h-none w-screen max-w-none bg-transparent backdrop:bg-slate-950/35 backdrop:backdrop-blur-[2px] open:flex">
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside
        className={`flex h-full w-full ${wide ? "max-w-5xl" : "max-w-2xl"} flex-col border-l border-slate-200 bg-white shadow-xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-950">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6">{children}</div>
      </aside>
    </dialog>
  );
}
