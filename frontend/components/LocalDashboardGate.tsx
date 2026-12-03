"use client";

import { useEffect, useState } from "react";
import { DashboardWorkspace } from "@/components/DashboardWorkspace";
import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceAuthNotice } from "@/components/ui/WorkspaceAuthNotice";
import { getStoredLocalToken, setStoredLocalToken } from "@/lib/api";

interface LocalEmployerSession {
  email: string;
  company_name: string;
}

export function LocalDashboardGate() {
  const [loading, setLoading] = useState(true);
  const [employer, setEmployer] = useState<LocalEmployerSession | null>(null);

  useEffect(() => {
    let active = true;
    const token = getStoredLocalToken();
    const headers = new Headers();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    fetch("/api/auth/local", {
      credentials: "include",
      headers,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          authenticated?: boolean;
          employer?: LocalEmployerSession;
        };
      })
      .then((data) => {
        if (!active) return;
        if (data?.authenticated && data.employer) {
          setEmployer(data.employer);
        } else {
          setStoredLocalToken(null);
          setEmployer(null);
        }
      })
      .catch(() => {
        if (active) setEmployer(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (!employer) {
    return (
      <WorkspaceAuthNotice message="Sign in with your local employer account or launch the seeded Acme Cloud Systems workspace from the Sign In page." />
    );
  }

  return (
    <DashboardWorkspace
      userEmail={employer.email}
      initialCompanyName={employer.company_name}
    />
  );
}
