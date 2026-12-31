"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { API_BASE_URL, isSupabaseConfigured } from "@/lib/config";

type Inbox = {
  joined: boolean;
  invites: { id: string; role: string; employers: { company_name: string; email: string } }[];
};

export function WorkspaceInvitations() {
  const [inbox, setInbox] = useState<Inbox>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (isSupabaseConfigured() && !API_BASE_URL)
      void apiRequest<Inbox>("/api/invitations", { auth: true }).then(setInbox).catch(() => {});
  }, []);
  async function change(id?: string) {
    if (!window.confirm(id ? "Switch to this team workspace? You can leave to return to your own dashboard." :
      "Leave this team? You will need a new invitation to rejoin.")) return;
    try {
      await apiRequest("/api/invitations", {
        auth: true, method: id ? "POST" : "DELETE", body: id ? JSON.stringify({ id }) : undefined,
      });
      window.history.replaceState(null, "", "/dashboard");
      window.location.reload();
    } catch { setError(true); }
  }
  if (!inbox || (!inbox.joined && !inbox.invites.length)) return null;
  return <aside className="border-b border-blue-100 bg-blue-50 p-3 text-center text-sm text-blue-950">
    {inbox.joined && <button className="underline" onClick={() => change()}>Leave team and return to your account</button>}
    {inbox.invites.map(i => <p key={i.id}>
      {i.employers.company_name} ({i.employers.email}) invited you as a {i.role}.{" "}
      <button className="font-semibold underline" onClick={() => change(i.id)}>Join team</button>
    </p>)}
    {error && <p role="alert">Could not switch workspaces. Refresh and try again.</p>}
  </aside>;
}
