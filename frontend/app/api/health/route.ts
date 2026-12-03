import { NextResponse } from "next/server";
import { API_BASE_URL, APP_NAME, isSupabaseConfigured } from "@/lib/config";

interface BackendHealthPayload {
  status: string;
  app_name: string;
  version: string;
  environment: string;
  integrations: {
    supabase_configured: boolean;
    gemini_configured: boolean;
  };
}

export async function GET() {
  const frontendSupabaseConfigured = isSupabaseConfigured();

  let backendReachable = false;
  let backendStatus: BackendHealthPayload | null = null;
  let backendError: string | null = null;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);

    const res = await fetch(`${API_BASE_URL}/api/v1/health`, {
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (res.ok) {
      backendStatus = (await res.json()) as BackendHealthPayload;
      backendReachable = true;
    } else {
      backendError = `HTTP ${res.status}`;
    }
  } catch (err) {
    backendError =
      err instanceof Error ? err.message : "Backend server unreachable";
  }

  return NextResponse.json({
    status: "ok",
    appName: APP_NAME,
    frontend: {
      status: "ok",
      supabaseConfigured: frontendSupabaseConfigured,
    },
    backend: {
      url: API_BASE_URL,
      reachable: backendReachable,
      health: backendStatus,
      error: backendError,
    },
  });
}
