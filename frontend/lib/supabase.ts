import { createClient } from "@/lib/supabase/client";

export { createClient };

export function getSupabaseBrowserClient() {
  return createClient();
}
