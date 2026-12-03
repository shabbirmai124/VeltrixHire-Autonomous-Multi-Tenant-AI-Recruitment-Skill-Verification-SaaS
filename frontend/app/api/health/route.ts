import { NextResponse } from "next/server";
import { APP_NAME, isSupabaseConfigured } from "@/lib/config";
import { buildV1HealthPayload, type V1HealthPayload } from "@/lib/server/health";

export async function GET() {
  const frontendSupabaseConfigured = isSupabaseConfigured();
  const externalApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim() || "";

  let backendReachable = true;
  let backendStatus: V1HealthPayload | null = null;
  let backendError: string | null = null;

  if (externalApiUrl) {
    backendReachable = false;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${externalApiUrl}/api/v1/health`, {
        cache: "no-store",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        backendStatus = (await res.json()) as V1HealthPayload;
        backendReachable = true;
      } else {
        backendError = `HTTP ${res.status}`;
      }
    } catch (err) {
      backendError =
        err instanceof Error ? err.message : "Backend server unreachable";
    }
  } else {
    backendStatus = buildV1HealthPayload();
  }

  return NextResponse.json({
    status: "ok",
    appName: APP_NAME,
    frontend: {
      status: "ok",
      supabaseConfigured: frontendSupabaseConfigured,
    },
    backend: {
      url: externalApiUrl || "Integrated Next.js API (/api/v1)",
      reachable: backendReachable,
      health: backendStatus,
      error: backendError,
    },
  });
}
