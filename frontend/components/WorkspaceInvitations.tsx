"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { createClient } from "@/lib/supabase/client";
import type { WorkspaceSettings } from "@/lib/types";

interface Invitation {
  id: string;
  company_name: string;
  owner_email: string;
  role: "reviewer" | "recruiter";
}

export function WorkspaceInvitations({ workspace }: { workspace: WorkspaceSettings }) {
  const { pushToast } = useToast();
  const [offers, setOffers] = useState<Invitation[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const isOwner = workspace.role === "owner";

  useEffect(() => {
    if (!isOwner) return;
    let active = true;
    async function load() {
      try {
        const { data, error } = await createClient().rpc("workspace_invitations");
        if (error) throw error;
        if (active) setOffers(data ?? []);
      } catch {
        if (active) setUnavailable(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [isOwner]);

  async function changeMembership(invitationId?: string) {
    if (busy) return;
    setBusy(true);
    try {
      const client = createClient();
      const { data, error } = invitationId
        ? await client.rpc("accept_workspace_invitation", { invitation_id: invitationId })
        : await client.rpc("leave_workspace", { workspace_id: workspace.id });
      if (error || data !== true) throw new Error("Membership change was not confirmed.");
      window.location.replace("/dashboard");
    } catch {
      setBusy(false);
      pushToast("Could not change teams. Refresh the page to check your access.", "error");
    }
  }

  const button = "rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";
  if (unavailable) {
    return <p role="status" className="text-sm text-amber-800">Invitations could not be loaded. Refresh to try again or ask the administrator to check the Supabase setup.</p>;
  }
  if (isOwner && !offers.length) return null;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-700">
      <h2 className="font-semibold text-slate-950">{isOwner ? "Workspace invitations" : workspace.company_name}</h2>
      {isOwner ? (
        <>
          <p className="mt-1">Joining opens the team dashboard. Your own workspace stays available when you leave the team.</p>
          <ul className="mt-3 divide-y divide-slate-100">
            {offers.map((offer) => (
              <li key={offer.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 break-words">
                  <p className="font-medium text-slate-950">{offer.company_name}</p>
                  <p className="text-xs text-slate-600">{offer.owner_email} · {offer.role}</p>
                </div>
                <button className={button} disabled={busy} onClick={() => void changeMembership(offer.id)}>
                  Join team
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p>{confirmLeave ? "Leaving removes your team access. You will need a new invitation to return." : "You can leave this team to return to your own workspace."}</p>
          {confirmLeave && <button disabled={busy} className={button} onClick={() => setConfirmLeave(false)}>Cancel</button>}
          <button disabled={busy} className={button} onClick={() => confirmLeave ? void changeMembership() : setConfirmLeave(true)}>
            {confirmLeave ? "Confirm leaving" : "Leave team"}
          </button>
        </div>
      )}
    </section>
  );
}
