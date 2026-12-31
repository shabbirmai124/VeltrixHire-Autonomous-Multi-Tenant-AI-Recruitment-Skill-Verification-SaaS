"use client";

import { useSyncExternalStore } from "react";
import { Bookmark } from "lucide-react";
import { parseBookmarks } from "@/lib/job-search";
import { useToast } from "@/components/ui/ToastProvider";

const key = "veltrixhire.saved-roles.v1";
const changed = "veltrixhire:bookmarks";

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(changed, notify);
  };
}

function snapshot() {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useSavedRoles() {
  const saved = useSyncExternalStore(subscribe, snapshot, () => null);
  const { pushToast } = useToast();

  function toggle(id: string) {
    const current = parseBookmarks(snapshot());
    const removing = current.includes(id);
    const next = removing ? current.filter((item) => item !== id) : [...current, id];
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(changed));
      pushToast(removing ? "Removed from saved roles." : "Role saved in this browser.", "success");
    } catch {
      pushToast("Enable browser storage to save roles on this device.", "error");
    }
  }

  return { ids: parseBookmarks(saved), toggle };
}

export function SaveRoleButton({ title, saved, onClick, compact = false }: {
  title: string;
  saved: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  const label = saved ? "Remove from saved roles" : "Save role";
  return (
    <button
      type="button"
      title={label}
      aria-label={`${label} — ${title}`}
      aria-pressed={saved}
      onClick={onClick}
      className={`inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-lg text-sm font-medium hover:bg-blue-50 hover:text-brand aria-pressed:text-brand ${compact ? "text-slate-500" : "border border-slate-200 bg-white px-3 text-slate-700"}`}
    >
      <Bookmark size={18} fill={saved ? "currentColor" : "none"} />
      {!compact && (saved ? "Saved" : "Save role")}
    </button>
  );
}
