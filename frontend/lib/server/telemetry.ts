import { randomUUID } from "node:crypto";

export function langfuseConfigured() {
  return Boolean(process.env.LANGFUSE_PUBLIC_KEY?.trim() && process.env.LANGFUSE_SECRET_KEY?.trim());
}

// Only export timings and model usage. Never send prompts, answers or identifiers.
export async function exportUsage(usage: {
  operation: string; model: string; prompt_tokens: number; completion_tokens: number; latency_ms: number;
}) {
  if (!langfuseConfigured()) return;
  const host = (process.env.LANGFUSE_HOST?.trim() || "https://cloud.langfuse.com").replace(/\/+$/, "");
  const key = Buffer.from(process.env.LANGFUSE_PUBLIC_KEY!.trim() + ":" +
    process.env.LANGFUSE_SECRET_KEY!.trim()).toString("base64");
  const timestamp = new Date().toISOString();
  try {
    if (new URL(host).protocol !== "https:") throw new Error();
    const response = await fetch(host + "/api/public/ingestion", {
      method: "POST", headers: { Authorization: "Basic " + key, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(2500), redirect: "error",
      body: JSON.stringify({ batch: [{
        id: randomUUID(), type: "trace-create", timestamp,
        body: { id: randomUUID(), name: usage.operation, timestamp, metadata: {
          model: usage.model, latency_ms: usage.latency_ms,
          prompt_tokens: usage.prompt_tokens, completion_tokens: usage.completion_tokens,
        } },
      }] }),
    });
    if (!response.ok || (await response.json()).errors?.length) throw new Error();
  } catch {
    console.warn("Langfuse usage export failed");
  }
}
