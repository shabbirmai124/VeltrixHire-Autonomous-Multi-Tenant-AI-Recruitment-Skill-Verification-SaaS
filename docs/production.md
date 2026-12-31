# Launch VeltrixHire with Stripe

Use the integrated Next.js server with Supabase for paid workspaces. The standalone FastAPI demo stores workspace data in memory. A push to GitHub does not provision a database, open a merchant account or deploy the application.

## 1. Prepare separate staging and production environments

Use two Supabase projects, two HTTPS origins and separate Stripe test and live settings. Keep test customers and subscriptions out of the production database. Confirm that Stripe supports your business location, verify your business and connect a payout account before offering subscriptions.

Use Node.js 22.13+ or 24. From the repository root, run `npm install` and `npm run build`. Configure public variables **before building** and server secrets in your host’s private environment settings. Redeploy after changes. Never commit populated environment files.

For a self-hosted Node deployment, package the public files with the standalone server after each build. Run these commands from the repository root. Supply the runtime environment through your host and terminate HTTPS at the reverse proxy.

```sh
cp -R frontend/public frontend/.next/standalone/frontend/
cp -R frontend/.next/static frontend/.next/standalone/frontend/.next/
HOSTNAME=0.0.0.0 PORT=3000 ENVIRONMENT=production node frontend/.next/standalone/frontend/server.js
```

For a managed Next.js platform, use its framework build and serving defaults. The environment settings below apply to both deployment options.

| Setting | Value |
| --- | --- |
| `ENVIRONMENT` | Use `staging` for test mode and `production` for live mode. Use a preview deployment for Vercel staging. A production Node build alone does not select live mode. |
| `APP_PUBLIC_URL` | Canonical HTTPS origin without a path, such as `https://hire.example.org` |
| `NEXT_PUBLIC_API_URL`, `PYTHON_BACKEND_URL` | Leave both empty |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project URL and browser-safe key |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Same project URL and server-only service key |
| `SUPABASE_STORAGE_BUCKET` | Private bucket named `resumes` |

Back up any existing project. In the Supabase SQL editor, run these files in order. For an existing installation, apply only outstanding migrations after confirming the base schema matches. Review active memberships first. Each account can join one other workspace at a time.

1. [Base schema](../supabase/schema.sql) for a fresh project
2. [Access policies and embedding versions](../supabase/migrations/20261229_v2_hardening.sql)
3. [Stripe accounts, event receipts and role limits](../supabase/migrations/20261231_billing.sql)
4. [Atomic screenings, grading and team permissions](../supabase/migrations/20270101_screening.sql)

Set the Supabase Auth site URL to the app origin and allow its exact `/auth/callback` URL. Require email verification and configure authenticated SMTP for sign-up and recovery. Team invitations appear in the verified recipient’s dashboard. Share the sign-in URL with them. Joining switches workspaces until they leave.

## 2. Configure recurring billing

1. Create **Veltrix Pro** with a flat USD 49.00 recurring monthly price, quantity one, licensed usage. Set `STRIPE_PRO_PRICE_ID` to its `price_` ID and `STRIPE_SECRET_KEY` to the corresponding server key. Use `sk_test_` in staging and `sk_live_` in production.
2. Enable the default Stripe customer portal with invoice history, payment method updates and cancellation at period end. Disable plan and quantity changes. Configure receipts and payment recovery emails. Review tax obligations, pricing, cancellation and refund terms before launch.
3. Add a Stripe snapshot webhook destination at `https://YOUR-DOMAIN/api/billing/webhook`. Set `STRIPE_WEBHOOK_SECRET` to that endpoint’s signing secret. Preserve the raw body and Stripe-Signature header. Subscribe to the following events.

```text
checkout.session.completed
checkout.session.async_payment_succeeded
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
customer.subscription.paused
customer.subscription.resumed
invoice.paid
invoice.payment_failed
invoice.payment_action_required
invoice.voided
```

Only the workspace owner can open Checkout or the portal. Stripe events trigger a fresh subscription lookup. Pro requires an active, unpaused subscription with the matching price, workspace and paid latest invoice. A browser redirect never grants access. Scheduled cancellations retain access while eligible. Past-due or ended subscriptions lose Pro access. Screening counts persist on downgrade. Existing roles remain available for review.

Monitor failed webhook deliveries and retry from Stripe after recovery. Replaying an already applied event does not reapply it. Review refunds and disputes manually and cancel the subscription in Stripe when access should end. A refund by itself can leave a subscription active. Resolve open Checkout sessions before deleting accounts. bKash, Nagad and bank transfer are manual requests. Verify funds independently before any manual plan change. Avoid mixing manual and Stripe provisioning for a workspace.

## 3. Connect hiring services

- **Gemini** requires `GEMINI_API_KEY`, `AI_MODEL_FAST`, `AI_MODEL_REASONING` and `AI_EMBEDDING_MODEL`. Choose model IDs available to your project without the `models/` prefix. Validate structured output and retrieval embeddings with `AI_EMBEDDING_DIMENSIONS=768`. Re-embed existing records before switching embedding models.
- **Resend** requires `RESEND_API_KEY` and `RESEND_FROM_EMAIL` on a verified sending domain. Test assessment invitations and shortlist alerts with controlled inboxes. Review delivery logs for bounces.
- **E2B** uses `E2B_API_KEY` for isolated Python execution with internet access disabled. Without it, production offers syntax checks. TypeScript supports syntax checks only.
- **Langfuse** is optional. Set `LANGFUSE_HOST` to your regional HTTPS origin and supply `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY`. Verify that traces contain model usage and timings only.
- **Calendly** uses a scheduling link configured in workspace or job settings. Check the destination with a synthetic shortlisted candidate.

## 4. Release checks

Run `npm run check:production` with live settings available to the process or in the ignored `frontend/.env.local`. This read-only check validates configuration, queries database metadata and storage settings, checks Stripe account, price, portal and webhook coverage, and checks Gemini model methods. It cannot verify the webhook secret, email delivery, sandbox execution or end-to-end payments.

Before opening sign-ups, complete these checks in staging with synthetic data.

- [ ] Sign up two independent employers, verify recovery and test invitation acceptance and removal. Confirm each tenant can access only its own resumes and billing. Verify private storage, backup restoration and account deletion.
- [ ] Publish a job, submit a PDF and DOCX, open the email link, reload a timed assessment and submit twice. Verify one grade, one notification and one screening per successful application.
- [ ] Use [Stripe test payments](https://docs.stripe.com/testing) for success, authentication, decline and cancellation. Verify a signed event activates the correct workspace once. Replay the event, simulate a failed renewal and recovery, then cancel through the portal and confirm downgrade.
- [ ] Configure shared ingress rate limits and upload limits, provider budget alerts, error monitoring and webhook failure alerts. In-process rate limits apply per server instance. Review retention, privacy, regional hiring requirements, human review and vendor data processing terms.
- [ ] Repeat the read-only checks against the deployed live environment. Verify delivery of a signed event to the live endpoint and confirm the first authorized subscription, invoice and payout in Stripe.
