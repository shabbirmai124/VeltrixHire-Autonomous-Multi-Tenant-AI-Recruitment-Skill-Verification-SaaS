import { getSupabaseServerConfig } from "@/lib/server/supabase-backend";

export interface V1HealthPayload {
  status: string;
  app_name: string;
  version: string;
  integrations: {
    supabase_configured: boolean;
    gemini_configured: boolean;
  };
}

export function buildV1HealthPayload(): V1HealthPayload {
  const supabaseCfg = getSupabaseServerConfig();
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());

  return {
    status: "ok",
    app_name: process.env.APP_NAME?.trim() || "VeltrixHire",
    version: process.env.APP_VERSION?.trim() || "0.3.0",
    integrations: {
      supabase_configured: Boolean(supabaseCfg),
      gemini_configured: geminiConfigured,
    },
  };
}
