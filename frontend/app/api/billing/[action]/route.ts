import { productionUnavailable } from "@/lib/server/production";
import { createBillingSession, processStripeEvent, stripeClient, stripeConfig } from "@/lib/server/payments";
import { AuthHttpError, authenticateEmployerFromSupabase, getSupabaseAdminClient } from "@/lib/server/supabase-backend";
import { checkSlidingWindowRateLimit } from "@/lib/server/rate-limit";

export async function POST(request: Request, context: RouteContext<"/api/billing/[action]">) {
  const { action } = await context.params;
  try {
    const config = stripeConfig();
    const db = getSupabaseAdminClient();
    if (!config || !db) throw new AuthHttpError(503, "Online billing is unavailable.");
    const stripe = stripeClient(config);
    if (action === "webhook") {
      const signature = request.headers.get("stripe-signature");
      if (!signature) throw new AuthHttpError(400, "Missing webhook signature.");
      const raw = await request.text();
      if (raw.length > 1048576) throw new AuthHttpError(413, "Event too large.");
      await processStripeEvent(db, stripe, config, raw, signature);
      return Response.json({ received: true });
    }
    if (action !== "checkout" && action !== "portal")
      throw new AuthHttpError(404, "Unknown billing action.");
    if (productionUnavailable()) throw new AuthHttpError(503, "Workspace configuration is incomplete.");
    const owner = await authenticateEmployerFromSupabase(db, request.headers.get("authorization"));
    if (!checkSlidingWindowRateLimit("billing:" + owner.actor_user_id, 10, 60000).allowed)
      throw new AuthHttpError(429, "Please wait before starting another session.");
    const { url } = await createBillingSession(db, stripe, config, owner, action);
    if (!url) throw new Error("No hosted session URL");
    return Response.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthHttpError)
      return Response.json({ detail: error.message }, { status: error.status });
    console.error("Billing request failed", action, error instanceof Error ? error.name : "ProviderError");
    return Response.json({ detail: "Could not reach the billing service. Please retry." }, { status: 502 });
  }
}
