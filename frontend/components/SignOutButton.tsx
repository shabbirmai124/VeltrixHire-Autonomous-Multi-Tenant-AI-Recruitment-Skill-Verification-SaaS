"use client";

import { useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { LogOut, Loader2 } from "lucide-react";
import { clearLegacyLocalTokenStorage } from "@/lib/api";
import { isSupabaseConfigured } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const { pushToast } = useToast();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    if (loading) return;
    setLoading(true);
    try {
      clearLegacyLocalTokenStorage();
      if (isSupabaseConfigured()) {
        const supabase = createClient();
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      } else {
        const response = await fetch("/api/auth/local", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({ action: "logout" }),
        });
        if (!response.ok || !(await response.json()).ok) {
          throw new Error("Logout was not confirmed.");
        }
      }
      // Discard cached dashboard state only after the server confirms sign-out.
      window.location.replace("/login");
    } catch {
      pushToast("Sign-out could not be confirmed. Please try again.", "error");
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleSignOut()}
      disabled={loading}
      className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 disabled:opacity-60 whitespace-nowrap shrink-0"
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <LogOut className="h-3.5 w-3.5" />
      )}
      {loading ? "Signing out…" : "Sign out"}
    </button>
  );
}
