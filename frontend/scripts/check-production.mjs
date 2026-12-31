// Read-only. Never log provider responses, URLs, identifiers or credentials.
import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";

const env = process.env;
const value = name => env[name]?.trim() || "";
function check(label, ok) {
  console.log(ok ? "PASS" : "BLOCKED", label);
  if (!ok) process.exitCode = 1;
  return ok;
}
async function probe(label, fn) {
  try { check(label, await fn()); }
  catch { check(label, false); }
}
function origin(url) {
  try { return new URL(url).origin === url && url.startsWith("https://"); }
  catch { return false; }
}

const app = value("APP_PUBLIC_URL").replace(/\/+$/, "");
check("ENVIRONMENT=production", value("ENVIRONMENT") === "production");
check("APP_PUBLIC_URL is an HTTPS origin", origin(app));
check("Integrated API", !value("PYTHON_BACKEND_URL") && !value("NEXT_PUBLIC_API_URL"));
const url = value("NEXT_PUBLIC_SUPABASE_URL");
const key = value("SUPABASE_SERVICE_ROLE_KEY");
const browser = value("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") || value("NEXT_PUBLIC_SUPABASE_ANON_KEY");
if (check("Supabase URL, browser key and service role", origin(url) &&
    (!value("SUPABASE_URL") || url === value("SUPABASE_URL")) && key && browser &&
    browser !== key && !browser.startsWith("sb_secret_"))) {
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(10000) }) } });
  await probe("Database billing and embedding columns", async () => {
    for (const [table, columns] of [["stripe_accounts","revision,entitled"], ["stripe_events","event_id"],
        ["jobs","embedding_model"], ["applications","embedding_model"]]) {
      if ((await db.from(table).select(columns).limit(0)).error) return false;
    }
    return true;
  });
  await probe("Private resume bucket", async () =>
    (await db.storage.getBucket(value("SUPABASE_STORAGE_BUCKET") || "resumes")).data?.public === false);
}
const id = value("STRIPE_PRO_PRICE_ID");
if (check("Live Stripe credentials and price ID", /^sk_live_\w+$/.test(value("STRIPE_SECRET_KEY")) &&
    /^whsec_\w+$/.test(value("STRIPE_WEBHOOK_SECRET")) && /^price_\w+$/.test(id))) {
  const stripe = new Stripe(value("STRIPE_SECRET_KEY"), { timeout: 10000, maxNetworkRetries: 0 });
  await probe("Stripe charges and payouts enabled", async () => {
    const account = await stripe.accounts.retrieve();
    return account.charges_enabled && account.payouts_enabled;
  });
  await probe("Active USD 49 monthly price", async () => {
    const p = await stripe.prices.retrieve(id);
    return p.active && p.livemode && p.unit_amount === 4900 && p.currency === "usd" &&
      p.recurring?.interval === "month" && p.recurring.interval_count === 1 && p.recurring.usage_type === "licensed";
  });
  await probe("Default customer portal supports cancellation", async () =>
    (await stripe.billingPortal.configurations.list({ active: true, is_default: true })).data
      .some(p => p.features.subscription_cancel.enabled));
  await probe("Live Stripe webhook coverage", async () => {
    const required = ["checkout.session.completed", "checkout.session.async_payment_succeeded",
      "customer.subscription.created","customer.subscription.updated","customer.subscription.deleted",
      "customer.subscription.paused","customer.subscription.resumed","invoice.paid",
      "invoice.payment_failed","invoice.payment_action_required","invoice.voided"];
    for await (const hook of stripe.webhookEndpoints.list({ limit: 100 })) {
      if (hook.url === app + "/api/billing/webhook" && hook.livemode && hook.status === "enabled" &&
          (hook.enabled_events.includes("*") || required.every(e => hook.enabled_events.includes(e)))) return true;
    }
    return false;
  });
}
check("Verified sender settings supplied", value("RESEND_API_KEY").startsWith("re_") &&
  /@[^@\s]+\./.test(value("RESEND_FROM_EMAIL")) && !value("RESEND_FROM_EMAIL").includes("@resend.dev"));
check("Embedding dimensions match pgvector", Number(value("AI_EMBEDDING_DIMENSIONS") || value("EMBEDDING_DIMENSIONS") || 768) === 768);
for (const name of ["AI_MODEL_FAST","AI_MODEL_REASONING","AI_EMBEDDING_MODEL"]) {
  if (check("GEMINI_API_KEY and " + name, value("GEMINI_API_KEY") && value(name))) {
    await probe(name + " method available", async () => {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(value(name)),
        { headers: { "x-goog-api-key": value("GEMINI_API_KEY") }, redirect: "error", signal: AbortSignal.timeout(8000) });
      return r.ok && (await r.json()).supportedGenerationMethods?.includes(
        name === "AI_EMBEDDING_MODEL" ? "embedContent" : "generateContent");
    });
  }
}
if (!value("E2B_API_KEY")) console.log("INFO Python execution disabled, syntax checks only");
if (value("LANGFUSE_PUBLIC_KEY") || value("LANGFUSE_SECRET_KEY"))
  check("Langfuse configuration", value("LANGFUSE_PUBLIC_KEY") && value("LANGFUSE_SECRET_KEY") &&
    origin(value("LANGFUSE_HOST") || "https://cloud.langfuse.com"));
console.log("Complete the end-to-end tests in docs/production.md before accepting payments.");
