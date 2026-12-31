import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AuthHttpError, type AuthenticatedEmployer } from "./supabase-backend";

export function stripeConfig(env = process.env) {
  const key = env.STRIPE_SECRET_KEY?.trim() || "";
  const secret = env.STRIPE_WEBHOOK_SECRET?.trim() || "";
  const price = env.STRIPE_PRO_PRICE_ID?.trim() || "";
  const origin = env.APP_PUBLIC_URL?.trim().replace(/\/+$/, "") || "";
  const live = key.startsWith("sk_live_");
  if (!/^sk_(test|live)_\w+$/.test(key) || !secret.startsWith("whsec_") ||
      !/^price_\w+$/.test(price) || env.PYTHON_BACKEND_URL?.trim() ||
      env.NEXT_PUBLIC_API_URL?.trim()) return null;
  try {
    const url = new URL(origin);
    if (url.origin !== origin || (url.protocol !== "https:" &&
      (live || url.protocol !== "http:" || url.hostname !== "localhost"))) return null;
  } catch { return null; }
  if (live && env.ENVIRONMENT !== "production") return null;
  if (!live && (env.ENVIRONMENT === "production" || env.VERCEL_ENV === "production")) return null;
  return { key, secret, price, live, url: origin + "/dashboard/billing" };
}

type Config = NonNullable<ReturnType<typeof stripeConfig>>;
export function stripeClient(config: Config) {
  return new Stripe(config.key, { timeout: 8000, maxNetworkRetries: 1 });
}

type Account = {
  employer_id: string;
  customer_id: string;
  livemode: boolean;
  subscription_status: string;
  cancel_at_period_end: boolean;
  revision: number;
};

export async function stripeAccount(db: SupabaseClient, by: "employer_id" | "customer_id", id: string) {
  const { data, error } = await db.from("stripe_accounts").select("*").eq(by, id).maybeSingle();
  if (error) throw new AuthHttpError(503, "Billing storage is unavailable.");
  return data as Account | null;
}

export function isProPrice(price: Stripe.Price, config: Config) {
  return price.id === config.price && price.livemode === config.live &&
    price.currency === "usd" && price.unit_amount === 4900 &&
    price.recurring?.interval === "month" && price.recurring.interval_count === 1 &&
    price.recurring.usage_type === "licensed";
}

export function subscriptionState(subscriptions: Stripe.Subscription[], account: Account, config: Config) {
  const related = subscriptions.filter(s =>
    s.customer === account.customer_id && s.livemode === config.live &&
    s.metadata.workspace_id === account.employer_id &&
    !["canceled", "incomplete_expired"].includes(s.status));
  const paid = related.find(s => s.status === "active" && !s.pause_collection &&
    typeof s.latest_invoice === "object" && s.latest_invoice?.status === "paid" &&
    s.items.data.length === 1 && s.items.data[0].quantity === 1 &&
    isProPrice(s.items.data[0].price, config));
  const subscription = paid ?? related[0];
  return {
    p_subscription: subscription?.id ?? null,
    p_status: subscription?.status ?? "none",
    p_cancel: Boolean(subscription?.cancel_at_period_end || subscription?.cancel_at),
    p_paid: Boolean(paid),
  };
}

async function currentState(stripe: Stripe, account: Account, config: Config) {
  const subscriptions = await stripe.subscriptions.list({
    customer: account.customer_id, status: "all", limit: 100, expand: ["data.latest_invoice"],
  });
  if (subscriptions.has_more) throw new Error("Unexpected subscription volume");
  return subscriptionState(subscriptions.data, account, config);
}

export async function createBillingSession(
  db: SupabaseClient, stripe: Stripe, config: Config, owner: AuthenticatedEmployer,
  action: "checkout" | "portal"
) {
  if (owner.role !== "owner" || owner.actor_user_id !== owner.id)
    throw new AuthHttpError(403, "Only the workspace owner can manage payments.");
  let account = await stripeAccount(db, "employer_id", owner.id);
  if (account && account.livemode !== config.live)
    throw new AuthHttpError(409, "Billing environment mismatch. Contact support.");
  if (action === "portal") {
    if (!account) throw new AuthHttpError(409, "No Stripe customer for this workspace.");
    return stripe.billingPortal.sessions.create({ customer: account.customer_id, return_url: config.url });
  }
  if (owner.plan_tier !== "free_pilot")
    throw new AuthHttpError(409, "This workspace already has Pro.");
  const price = await stripe.prices.retrieve(config.price);
  if (!price.active || !isProPrice(price, config))
    throw new AuthHttpError(503, "Pro pricing is unavailable. Contact support.");

  const metadata = { workspace_id: owner.id };
  if (!account) {
    const customer = await stripe.customers.create({ email: owner.actor_email, metadata },
      { idempotencyKey: "workspace:" + owner.id });
    const { error } = await db.from("stripe_accounts").upsert({
      employer_id: owner.id, customer_id: customer.id, livemode: config.live,
    }, { onConflict: "employer_id", ignoreDuplicates: true });
    if (error) throw error;
    account = await stripeAccount(db, "employer_id", owner.id);
    if (!account) throw new Error("Customer registration failed");
  }
  const customer = account.customer_id;
  if ((await currentState(stripe, account, config)).p_subscription)
    throw new AuthHttpError(409, "A subscription already exists. Open Manage billing to continue.");
  const open = await stripe.checkout.sessions.list({ customer, status: "open", limit: 10 });
  const existing = open.data.find(s => s.mode === "subscription" &&
    s.client_reference_id === owner.id && s.metadata?.price_id === config.price);
  if (existing?.url) return existing;
  if (open.data.length) throw new AuthHttpError(409, "A checkout is already in progress.");
  return stripe.checkout.sessions.create({
    mode: "subscription", customer, client_reference_id: owner.id,
    line_items: [{ price: config.price, quantity: 1 }],
    metadata: { ...metadata, price_id: config.price }, subscription_data: { metadata },
    success_url: config.url + "?checkout=success",
    cancel_url: config.url + "?checkout=cancel",
  }, { idempotencyKey: `pro:${customer}:${config.price}:${Math.floor(Date.now() / 60000)}` });
}

const events = new Set([
  "checkout.session.completed", "checkout.session.async_payment_succeeded",
  "customer.subscription.created", "customer.subscription.updated",
  "customer.subscription.deleted", "customer.subscription.paused",
  "customer.subscription.resumed", "invoice.paid", "invoice.payment_failed",
  "invoice.payment_action_required", "invoice.voided",
]);

export async function processStripeEvent(
  db: SupabaseClient, stripe: Stripe, config: Config, raw: string, signature: string
) {
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, signature, config.secret);
  } catch {
    throw new AuthHttpError(400, "Invalid webhook signature.");
  }
  if (event.livemode !== config.live) throw new AuthHttpError(400, "Wrong payment mode.");
  if (!events.has(event.type)) return;
  const object = event.data.object as { customer?: string };
  if (typeof object.customer !== "string") return;
  // Fetch after reading the revision. A concurrent update forces a fresh read.
  for (let i = 0; i < 3; i++) {
    const account = await stripeAccount(db, "customer_id", object.customer);
    if (!account || account.livemode !== config.live) return;
    const state = await currentState(stripe, account, config);
    const { data, error } = await db.rpc("sync_stripe_subscription", {
      p_customer: account.customer_id, p_live: config.live, p_revision: account.revision,
      p_event: event.id, ...state,
    });
    if (error) throw error;
    if (data === "applied" || data === "duplicate") return;
  }
  throw new Error("Subscription update conflict");
}
