"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, CheckCircle2, RefreshCw, AlertCircle } from "lucide-react";

interface HealthResponse {
  status: string;
  appName: string;
  frontend: {
    status: string;
    supabaseConfigured: boolean;
  };
  backend: {
    url: string;
    reachable: boolean;
    health: {
      status: string;
      app_name: string;
      version: string;
      environment: string;
      integrations: {
        supabase_configured: boolean;
        gemini_configured: boolean;
      };
    } | null;
    error: string | null;
  };
}

function StatusRow({
  label,
  ok,
  detail,
}: {
  label: string;
  ok: boolean;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3">
      <div className="flex items-center gap-2.5">
        {ok ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
        ) : (
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
        )}
        <span className="text-sm font-medium text-slate-200">{label}</span>
      </div>
      <span
        className={`text-xs font-mono ${
          ok ? "text-emerald-300" : "text-amber-300"
        }`}
      >
        {detail}
      </span>
    </div>
  );
}

async function fetchHealthStatus(): Promise<HealthResponse | null> {
  const res = await fetch("/api/health", { cache: "no-store" });
  if (!res.ok) {
    return null;
  }
  return (await res.json()) as HealthResponse;
}

export function SystemHealthCard() {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    try {
      const json = await fetchHealthStatus();
      if (json) {
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchHealthStatus()
      .then((json) => {
        if (active && json) {
          setData(json);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const backendIntegrations = data?.backend.health?.integrations;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Activity className="h-5 w-5 text-indigo-400" />
          <h2 className="text-base font-semibold text-white">
            Live System Health
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {!data ? (
        <p className="text-sm text-slate-400">Checking service endpoints...</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <StatusRow
            label="Next.js Frontend"
            ok={data.frontend.status === "ok"}
            detail="Online (/api/health)"
          />
          <StatusRow
            label="FastAPI Backend"
            ok={data.backend.reachable}
            detail={
              data.backend.reachable
                ? `Online v${data.backend.health?.version ?? "0.1.0"}`
                : `Offline (${data.backend.url})`
            }
          />
          <StatusRow
            label="Supabase (DB + Auth)"
            ok={
              data.frontend.supabaseConfigured &&
              Boolean(backendIntegrations?.supabase_configured)
            }
            detail={
              data.frontend.supabaseConfigured &&
              backendIntegrations?.supabase_configured
                ? "Configured"
                : "Needs .env keys"
            }
          />
          <StatusRow
            label="Google Gemini API"
            ok={Boolean(backendIntegrations?.gemini_configured)}
            detail={
              backendIntegrations?.gemini_configured
                ? "Configured"
                : data.backend.reachable
                ? "Needs GEMINI_API_KEY"
                : "Start backend to verify"
            }
          />
        </div>
      )}
    </section>
  );
}
