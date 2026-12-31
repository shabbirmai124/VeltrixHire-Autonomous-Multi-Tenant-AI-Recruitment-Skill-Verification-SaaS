import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import type { AuthenticatedEmployer } from "@/lib/server/supabase-backend";
import {
  createBillingSession, processStripeEvent, stripeClient, stripeConfig, subscriptionState,
} from "@/lib/server/payments";

const settings = {
  NODE_ENV: "test" as const, STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_WEBHOOK_SECRET: "whsec_fixture", STRIPE_PRO_PRICE_ID: "price_fixture",
  APP_PUBLIC_URL: "https://app.example.org",
};
const config = stripeConfig(settings)!;
const account = {
  employer_id: "workspace_1", customer_id: "cus_fixture", livemode: false,
  revision: 4, subscription_status: "none", cancel_at_period_end: false,
};
const owner = {
  id: account.employer_id, actor_user_id: account.employer_id, role: "owner",
  plan_tier: "free_pilot", actor_email: "test@example.org",
} as AuthenticatedEmployer;
const price = {
  id: config.price, currency: "usd", unit_amount: 4900, livemode: false, active: true,
  recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
};
const subscription = {
  customer: account.customer_id, metadata: { workspace_id: owner.id }, id: "sub_fixture",
  status: "active", livemode: false, latest_invoice: { status: "paid" },
  items: { data: [{ price, quantity: 1 }] },
};
const fixture = (overrides: object = {}) => ({ ...subscription, ...overrides } as unknown as Stripe.Subscription);

function database(rpc?: (name: string, values: Record<string, unknown>) => unknown) {
  return {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: account }) }) }) }),
    rpc,
  } as unknown as SupabaseClient;
}

test("Stripe rejects missing keys, insecure live origins, mixed modes and split stores", () => {
  assert.equal(config.url, "https://app.example.org/dashboard/billing");
  for (const change of [
    { STRIPE_WEBHOOK_SECRET: "" }, { APP_PUBLIC_URL: "http://app.example.org" },
    { ENVIRONMENT: "production" }, { STRIPE_SECRET_KEY: "sk_live_fixture" },
    { PYTHON_BACKEND_URL: "https://example.org" },
  ]) assert.equal(stripeConfig({ ...settings, ...change }), null);
});

test("only a paid matching monthly subscription grants access until cancellation", () => {
  for (const change of [
    { customer: "cus_other" }, { metadata: { workspace_id: "other" } },
    { status: "past_due" }, { status: "incomplete" }, { status: "canceled" },
    { pause_collection: {} }, { latest_invoice: { status: "open" } },
    { items: { data: [{ price: { ...price, id: "price_other" }, quantity: 1 }] } },
    { livemode: true },
  ]) assert.equal(subscriptionState([fixture(change)], account, config).p_paid, false);
  const state = subscriptionState([fixture({ cancel_at_period_end: true })], account, config);
  assert.equal(state.p_paid, true);
  assert.equal(state.p_cancel, true);
});

test("checkout and portal use server-side workspace and price; non-owners are refused", async () => {
  const stripe = stripeClient(config);
  const db = database();
  for (const action of ["checkout","portal"] as const) {
    await assert.rejects(createBillingSession(db, stripe, config, { ...owner, role: "reviewer" }, action), /owner/);
    await assert.rejects(createBillingSession(db, stripe, config, { ...owner, actor_user_id: "other" }, action), /owner/);
  }
  Object.assign(stripe.prices, { retrieve: async () => price });
  Object.assign(stripe.subscriptions, { list: async () => ({ data: [] }) });
  Object.assign(stripe.checkout.sessions, {
    list: async () => ({ data: [] }),
    create: async (input: Stripe.Checkout.SessionCreateParams, opts: Stripe.RequestOptions) => {
      assert.deepEqual(input.line_items, [{ price: config.price, quantity: 1 }]);
      assert.equal(input.customer, account.customer_id);
      assert.equal(input.subscription_data?.metadata?.workspace_id, owner.id);
      assert.ok(opts.idempotencyKey);
      return { url: "https://checkout.stripe.com/test" };
    },
  });
  Object.assign(stripe.billingPortal.sessions, {
    create: async (input: Stripe.BillingPortal.SessionCreateParams) => {
      assert.equal(input.customer, account.customer_id);
      return { url: "https://billing.stripe.com/test" };
    },
  });
  assert.equal((await createBillingSession(db, stripe, config, owner, "checkout")).url, "https://checkout.stripe.com/test");
  assert.equal((await createBillingSession(db, stripe, config, owner, "portal")).url, "https://billing.stripe.com/test");
  Object.assign(stripe.subscriptions, { list: async () => ({ data: [subscription] }) });
  await assert.rejects(createBillingSession(db, stripe, config, owner, "checkout"), /already exists/);
});

test("signed webhook retries a concurrent revision with fresh Stripe state and rejects tampering", async () => {
  const stripe = stripeClient(config);
  const raw = JSON.stringify({
    id: "evt_test", type: "invoice.paid", livemode: false, data: { object: { customer: account.customer_id } },
  });
  const signature = stripe.webhooks.generateTestHeaderString({ payload: raw, secret: config.secret });
  let calls = 0;
  const db = database((name, values) => {
    assert.equal(name, "sync_stripe_subscription");
    assert.equal(values.p_paid, calls === 0);
    assert.equal(values.p_event, "evt_test");
    return { data: ++calls === 1 ? "retry" : "applied" };
  });
  Object.assign(stripe.subscriptions, { list: async () => ({ data: calls ? [] : [subscription] }) });
  await assert.rejects(processStripeEvent(db, stripe, config, raw + " ", signature), /signature/);
  const old = stripe.webhooks.generateTestHeaderString({ payload: raw, secret: config.secret, timestamp: 1234 });
  await assert.rejects(processStripeEvent(db, stripe, config, raw, old), /signature/);
  assert.equal(calls, 0);
  await processStripeEvent(db, stripe, config, raw, signature);
  assert.equal(calls, 2);
});
