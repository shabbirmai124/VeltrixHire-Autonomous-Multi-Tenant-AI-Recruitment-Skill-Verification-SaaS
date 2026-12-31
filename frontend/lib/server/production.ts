import { getSupabaseEnv } from "@/lib/config";
import { getSupabaseServerConfig } from "./supabase-backend";

export function production() {
  return process.env.ENVIRONMENT?.trim() === "production" || process.env.VERCEL_ENV === "production";
}

// Keep public sample pages available during setup, but never accept real
// applicants into a transient store or proxy a paid workspace to the demo API.
export function productionUnavailable() {
  if (!production()) return false;
  const server = getSupabaseServerConfig();
  const browser = getSupabaseEnv();
  return !server || !browser || server.url !== browser.url ||
    !server.url.startsWith("https://") || Boolean(process.env.PYTHON_BACKEND_URL?.trim()) ||
    Boolean(process.env.NEXT_PUBLIC_API_URL?.trim());
}
