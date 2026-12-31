# VeltrixHire operations guide

[Back to the product tour](../README.md) · [Local setup](../README.md#run-locally) · [Automated checks](../README.md#testing)

## Choose a runtime

| Runtime | Request path | Data behavior |
| --- | --- | --- |
| Integrated demo | Browser → Next.js → TypeScript handlers | Seeded, in-memory data with no credentials required |
| Integrated with Supabase | Browser → Next.js → configured server integrations | Supabase-backed operations depend on the schema, credentials and policies |
| Split services | Browser → Next.js proxy → FastAPI | The Python routers use an in-memory store for several workflows, including job and application handling. Check persistence before deploying. |

The [Next.js API routes](../frontend/app/api/v1) and [FastAPI routers](../backend/app/routers) are separate implementations. They can have different seed data and provider coverage. A healthy API response confirms reachability, not durable storage or payment activation.

## Start the split services

Use the [local prerequisites](../README.md#run-locally). Run each block from the repository root in a separate terminal. The commands below use a POSIX shell.

**Terminal 1 — Python API**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 — Next.js**

```bash
npm install
PYTHON_BACKEND_URL=http://127.0.0.1:8000 npm run dev
```

Leave `NEXT_PUBLIC_API_URL` unset to use the same-origin proxy. Next.js forwards `/api/auth/local` and `/api/v1/*` when `PYTHON_BACKEND_URL` is set. Restart Next.js after changing this value.

| Check | Expected result |
| --- | --- |
| [Next.js health](http://localhost:3000/api/health) | Frontend status and configured integration indicators |
| [Versioned API health](http://localhost:3000/api/v1/health) | Health response through the route used by the app |
| [FastAPI health](http://127.0.0.1:8000/health) | Direct response from the Python service |
| [FastAPI docs](http://127.0.0.1:8000/docs) | Available operations, request fields and response schemas |

### Docker alternative

Use the [Dockerfile](../backend/Dockerfile) instead of running Uvicorn directly. Provide a local `backend/.env` based on the [backend template](../backend/.env.example). Keep populated files out of Git.

```bash
docker build -t veltrixhire-api ./backend
docker run --rm -p 127.0.0.1:8000:8000 --env-file backend/.env veltrixhire-api
```

## Configuration

Consult the [project template](../.env.example) and [Python settings](../backend/app/core/config.py). Next.js reads `frontend/.env.local`. For FastAPI, export environment variables or add `--env-file .env` to the Uvicorn command from the backend directory.

> [!IMPORTANT]
> Values prefixed with `NEXT_PUBLIC_` are available to browsers. Keep provider secrets and service-role keys on the server. Rotate any credentials previously exposed in source control or logs.

| Purpose | Variables | Guidance |
| --- | --- | --- |
| Runtime | `ENVIRONMENT`, `PYTHON_BACKEND_URL` | Set `ENVIRONMENT=production` explicitly for production. Leave the proxy URL unset for integrated mode. |
| Origins | `FRONTEND_ORIGIN`, `APP_PUBLIC_URL` | Set the browser origin and the public base URL for assessment links. |
| Local authentication | `LOCAL_SESSION_SECRET`, `DEMO_ACCOUNT_PASSWORD` | Use a unique, random signing secret of at least 32 characters. Keep the sample workspace separate from real data. |
| Supabase browser client | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Use only the project URL and publishable client key. |
| Database and storage | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` | Configure the server handling persistence. Check private bucket access with two independent tenants. |
| Gemini | `GEMINI_API_KEY`, `AI_MODEL_FAST`, `AI_MODEL_REASONING`, `AI_EMBEDDING_MODEL` | Confirm model access, processing terms and result quality with synthetic applications. |
| Embeddings | `AI_EMBEDDING_DIMENSIONS` | Match the schema’s 768 dimensions. Re-embed existing records before switching models. |
| AI request limits | `AI_REQUEST_TIMEOUT_SECONDS`, `AI_MAX_RETRIES` | Bound request time and retries. Monitor failures and costs. |
| Code execution | `E2B_API_KEY` | Configure isolated execution and restrict outbound traffic. Test behavior when the provider is unavailable. |
| Email | `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Verify the sending domain and check that invitation links point to the intended deployment. |
| Billing | `STRIPE_PAYMENT_LINK` | Supplies an external checkout link. A successful redirect alone does not grant a subscription. |
| Tracing | `LANGFUSE_HOST`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | Verify trace delivery and redact applicant data before enabling external telemetry. |

## API reference

Paths below are relative to `/api/v1`. Replace `:id` with the corresponding job, application, assessment or member ID. Employer operations require an authenticated session and the appropriate workspace permissions.

| Area | Requests |
| --- | --- |
| Demo | `GET /demo/workspace`, `GET /demo/jobs/:id` |
| Public roles | `GET /public/jobs`, `GET /public/jobs/:id`, `POST /jobs/:id/apply` |
| Job management | `GET /jobs`, `POST /jobs`, `PATCH /jobs/:id`, `DELETE /jobs/:id`, `POST /jobs/polish` |
| Ranking | `GET /jobs/:id/leaderboard`, `POST /jobs/:id/semantic-search`, `GET /jobs/:id/export.csv` |
| Candidates | `GET /candidates`, `PATCH /applications/:id/stage`, `POST /applications/bulk-stage` |
| Review | `GET /applications/:id/resume-url`, `GET /applications/:id/notes`, `POST /applications/:id/notes` |
| Assessment | `GET /assessments/:id`, then `POST` to its `/start`, `/telemetry`, `/run-code` or `/submit` route |
| Team | `GET /team/members`, `POST /team/invite`, `PATCH` or `DELETE /team/members/:id`, `GET` or `PATCH /team/settings` |
| Reporting | `GET /analytics/overview`, `GET /audit-logs`, `GET /audit-logs/export.csv` |
| Billing | `GET /billing/status`, `POST /billing/upgrade-request` |

The local session endpoint is [`/api/auth/local`](../frontend/app/api/auth/local), outside the versioned routes. The [frontend client](../frontend/lib/api.ts) shows how requests carry session credentials and headers.

## Before accepting real applications

- [ ] **Persistence and access** — Review the [database schema](../supabase/schema.sql) and [hardening migration](../supabase/migrations/20261229_v2_hardening.sql) in staging. Verify data survives restarts, test row-level security across tenants and restore a backup. Configure the deployed `/auth/callback` URL in Supabase Auth.
- [ ] **Applicant privacy** — Check consent, retention, deletion, signed resume URL expiry and access to audit exports. Review hosting and processing agreements before uploading personal data.
- [ ] **Assessment safety** — Keep local Python execution limited to trusted development inputs. Check [production fallback behavior](../frontend/lib/server/sandbox.ts) with E2B unavailable. Verify timer recovery and submission after a reload.
- [ ] **Human review** — Evaluate scores on representative examples. Provide a review and accommodation process for applicants. A focus change or paste event does not establish misconduct.
- [ ] **Billing and delivery** — Test email delivery, payment confirmation, reconciliation, refunds and cancellation. Stripe webhook reconciliation still needs implementation. Confirm local activation requests are handled by a designated reviewer.
- [ ] **Licensing** — Review the [project license](../LICENSE), third-party service terms and PyMuPDF’s AGPL or commercial licensing requirements before distribution.

The [Render blueprint](../render.yaml) describes a backend deployment. The [CI workflow](../.github/workflows/ci.yml) checks code and builds. Live service configuration and end-to-end payment processing require separate verification.
