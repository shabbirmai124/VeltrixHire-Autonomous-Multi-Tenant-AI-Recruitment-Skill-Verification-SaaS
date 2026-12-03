import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseEnv } from "@/lib/config";

export function createClient() {
  const env = getSupabaseEnv();
  if (!env) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in frontend/.env.local."
    );
  }

  return createBrowserClient(env.url, env.publishableKey);
}
