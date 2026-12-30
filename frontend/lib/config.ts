export const APP_NAME =
  process.env.NEXT_PUBLIC_APP_NAME?.trim() || "VeltrixHire";

export const SALES_EMAIL =
  process.env.NEXT_PUBLIC_SALES_EMAIL?.trim() || "";

export function salesLink(topic: string, message = ""): string {
  if (!SALES_EMAIL) return "https://github.com/shabbirmai124";
  return `mailto:${SALES_EMAIL}?subject=${encodeURIComponent(APP_NAME + " — " + topic)}&body=${encodeURIComponent(message)}`;
}

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.trim() || "";

export function getSupabaseEnv(): { url: string; publishableKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    "";

  if (!url || !publishableKey) {
    return null;
  }

  return { url, publishableKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null;
}
