# Employer authentication

VeltrixHire has two ways to identify an employer. Local sign-in uses a signed cookie and an in-memory account store. Supabase sign-in uses an access token that the API verifies with Supabase Auth. The server that handles a request also checks which workspace and actions the user can access.

**For existing FastAPI clients.** The local login, signup and demo responses now set a cookie and omit the JSON `token` field. Use a cookie jar or browser `credentials: "include"`. Send `X-Requested-With: XMLHttpRequest` on local auth POSTs and cookie-authenticated writes. Remove stale `Authorization` headers. An explicit invalid credential fails even if a valid cookie is present.

## Which service handles my request?

| Configuration | Sign-in | Protected requests |
| --- | --- | --- |
| No Supabase configuration and no `PYTHON_BACKEND_URL` | Next.js handles `/api/auth/local` | Next.js verifies the local cookie |
| `PYTHON_BACKEND_URL` set, Supabase unset | Next.js proxies local sign-in to FastAPI | FastAPI verifies its local cookie |
| Supabase public configuration in Next.js, `PYTHON_BACKEND_URL` set, Supabase configured in FastAPI | The browser signs in with Supabase | FastAPI verifies the bearer token |
| Supabase public configuration and an existing server-side admin client in standalone Next.js | The browser signs in with Supabase | The Next.js server verifies the bearer token |

The table assumes the default, same-origin API base. [Client configuration](../frontend/lib/config.ts) reads `NEXT_PUBLIC_API_URL`. Setting it sends API client requests directly to that server, while the local login form still posts to the Next.js origin. Leave it unset for the proxy flow.

## Follow one request

`GET /api/v1/jobs` lists jobs for the authenticated employer. `GET /api/v1/public/jobs` lists public openings. Candidates can also apply and use their assessment link without an employer account. Treat assessment links as private.

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js
    participant F as FastAPI
    participant S as Supabase Auth
    alt Split local mode
        B->>N: POST /api/auth/local
        N->>F: Forward login
        F->>F: Verify password and sign session
        F-->>N: Set-Cookie
        N-->>B: HttpOnly session cookie
        B->>N: GET /api/v1/jobs with cookie
        N->>F: Forward local session cookie
        F->>F: Verify signature, expiry and revocation
    else Split Supabase mode
        B->>S: Sign in with email and password
        S-->>B: Supabase session
        B->>N: GET /api/v1/jobs with bearer token
        N->>F: Forward access token
        F->>S: get_user(token)
        S-->>F: Verified user
    end
    F->>F: Resolve employer and filter jobs
    F-->>N: Workspace jobs
    N-->>B: JSON
```

In standalone mode, [the Next.js route](../frontend/app/api/v1/%5B...path%5D/route.ts) calls [`authenticateEmployer` and `handleListEmployerJobs`](../frontend/lib/server/handlers.ts) directly. In split mode, [the proxy helper](../frontend/lib/server/python-headers.ts) forwards the explicit authorization header or the single local session cookie. It leaves Supabase SSR cookies and unrelated browser cookies at Next.js. The receiving service checks the credential.

## Local passwords and sessions

1. [AuthForm](../frontend/components/AuthForm.tsx) sends the email, password and optional company name as JSON. The demo action selects the seeded account. Use HTTPS outside local development.
2. [Next.js](../frontend/app/api/auth/local/route.ts) or [FastAPI](../backend/app/routers/workspace.py) normalizes the email and stores a random salt and scrypt hash in memory on signup. Login compares a newly derived hash with the stored value using a timing-safe comparison. FastAPI masks the parsed password with [`SecretStr`](../backend/app/models/schemas.py) and [omits submitted input from login validation errors](../backend/app/main.py).
3. [TypeScript](../frontend/lib/server/local-auth.ts) and [Python](../backend/app/core/security.py) sign a base64url JSON payload with HMAC-SHA256. It includes employer and actor identifiers, email, company, role, a random session ID (`jti`) and expiry (`exp`). Anyone holding the token can read these fields. Keep passwords, API keys and candidate data out of it.
4. The response sets `veltrix_local_session` with `HttpOnly`, path `/` and a seven-day lifetime. HTTPS uses `Secure` and `SameSite=None`. Next.js also sets `Partitioned` on HTTPS. Local HTTP uses `SameSite=Lax`. The auth endpoint sets `Cache-Control: no-store`. [The client](../frontend/lib/api.ts) removes the old `veltrix_local_token` entry from session storage.
5. [The dashboard](../frontend/app/dashboard/page.tsx) checks the cookie or uses [LocalDashboardGate](../frontend/components/LocalDashboardGate.tsx) to query `GET /api/auth/local`. This endpoint reports authentication status and employer details. Each protected API request performs its own checks.
6. [Sign out](../frontend/components/SignOutButton.tsx) posts `logout`. The issuing process records the session ID as revoked and expires the cookie. Local sessions have no refresh token. Sign in again after expiry.

**Local state is temporary.** The stores, revocation records and rate limits live in one process. Restarts or multiple workers can produce different results. Next.js timestamps use milliseconds and FastAPI timestamps use seconds. Keep one issuer per deployment and sign in again after switching modes. Use separate signing secrets. A shared signing key does not synchronize accounts or revocations.

## Supabase credentials and tokens

- [The login form](../frontend/components/AuthForm.tsx) calls `signUp` or `signInWithPassword` through the [Supabase browser client](../frontend/lib/supabase/client.ts). When confirmation is required, [the callback](../frontend/app/auth/callback/route.ts) exchanges the code for a session and redirects to a local path.
- [The server client](../frontend/lib/supabase/server.ts) and [Next.js proxy](../frontend/proxy.ts) use the [SSR cookie adapter](../frontend/lib/supabase/middleware.ts) to keep session cookies current. The browser SDK manages the access and refresh tokens. The seven-day local cookie settings apply only to local sessions.
- [`apiRequest`](../frontend/lib/api.ts) gets the access token from the SDK for protected calls and sends `Authorization: Bearer <access_token>`. The API verifies it via [`getUser(token)` in Next.js](../frontend/lib/server/supabase-backend.ts) or [`get_user(token)` in FastAPI](../backend/app/services/auth_dep.py). The refresh token stays with the Supabase session. [The sign-out button](../frontend/components/SignOutButton.tsx) calls `supabase.auth.signOut()`.
- [Password recovery](../frontend/app/forgot-password/page.tsx) uses a Next.js rate-limit check followed by `resetPasswordForEmail`. [The reset page](../frontend/app/reset-password/page.tsx) calls `updateUser`. Email recovery requires Supabase.

## Authorization and limits

The [database schema](../supabase/schema.sql) creates employer profiles, defines workspace membership and enables row-level security. A privileged service-role client can bypass these policies. Server code must check workspace ownership and permissions before using it.

### Team access

[Next.js](../frontend/lib/server/supabase-backend.ts) and [FastAPI](../backend/app/services/auth_dep.py) check for active membership by verified Supabase user ID on each protected request. The authenticated actor ID stays separate from the employer ID. A failed membership query stops the request. An email match alone cannot establish access.

| Identity | Workspace and permissions |
| --- | --- |
| No active team membership | The user owns the personal workspace created by the signup trigger. |
| Active recruiter | Can manage job postings and candidate stages for the linked team. |
| Active reviewer | Can review candidates and add notes. Cannot edit jobs or move candidates between stages. |
| Multiple active teams | The API returns `409`. A workspace owner or administrator must resolve conflicting memberships. |
| Missing profile or unsupported team role | The API denies access with `403`. |

1. A workspace owner opens [Team access](../frontend/app/dashboard/team/page.tsx) and enters the teammate's email and role. [FastAPI's roster service](../backend/app/services/team.py) and the standalone Next.js handlers store the invitation in `employer_members`. This creates an in-app invitation. It sends no email.
2. The teammate signs in with a confirmed email and uses [Join team](../frontend/components/WorkspaceInvitations.tsx). Postgres checks the signed-in user, confirmed email and pending invitation together. Each user can join one team at a time.
3. **Leave team** removes that membership and reopens the user's personal workspace. Joining again requires a new invitation. Owners can change roles or remove members. The next API request resolves current permissions.

**Deployment order.** Apply the updated [schema](../supabase/schema.sql) to a test project before deploying the new app. It includes the profile trigger, membership checks, invitation functions and updated row-level policies. Existing projects should check the following read-only queries for multiple active teams, unsupported team roles and missing personal profiles. Resolve unexpected rows with the owners before switching versions.

```sql
select user_id, count(*) as active_teams
from public.employer_members
where status = 'active' and user_id is not null
group by user_id having count(*) > 1;

select id, employer_id, role from public.employer_members
where status = 'active' and (role not in ('reviewer', 'recruiter') or user_id is null);

select u.id from auth.users u
left join public.employers e on e.id = u.id where e.id is null;
```

**Storage limits.** FastAPI persists cloud profiles and team membership in Supabase. The [jobs router](../backend/app/routers/jobs.py) still uses process memory, as do candidate records and local audit events. The split cloud deployment requires an administrator to delete a cloud account. FastAPI returns `501` for that request to avoid falsely reporting a completed deletion. Local demo invitations only update the in-memory roster.

### Request results

| Result | Meaning |
| --- | --- |
| `401` | The protected endpoint received no usable credential, or the session was invalid, expired or revoked. |
| `403` | A role, ownership or cross-site request check refused the action. |
| `429` | The authentication rate limit was reached. Respect `Retry-After`. |
| `503` | FastAPI could not initialize or contact Supabase Auth, or a standalone Next.js handler lacks its configured verification service. |

Local sign-in and sign-out require a matching Origin host or the XMLHttpRequest header. FastAPI rejects a mismatched Origin even when the header is present. Next.js allows a loopback proxy exception with the header. Configure trusted proxies to overwrite client-supplied forwarded headers.

## Configuration checklist

- In split mode, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Next.js. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` together on FastAPI. [FastAPI settings](../backend/app/core/config.py) reject a partial pair at startup. A configured provider outage cannot switch the API to local mode.
- Keep `SUPABASE_SERVICE_ROLE_KEY`, `LOCAL_SESSION_SECRET` and provider secrets out of browser bundles, source control and logs. In split mode keep the service-role key on FastAPI. Redact request bodies, cookies and authorization headers in monitoring tools.
- For local auth, development can generate a temporary signing key. Set `ENVIRONMENT=production` and use a dedicated random `LOCAL_SESSION_SECRET` of at least 32 characters for each local issuer in production. Rotating that key invalidates existing local signatures.
- Register the application's `/auth/callback` and `/reset-password` URLs in Supabase. Check sign-in, confirmation, recovery and logout with a test account before deployment.

## Verify the flow

From the repository root, after installing dependencies, run the [frontend tests](../frontend/tests/auth-route.test.ts) and [FastAPI tests](../backend/tests/test_api_fastapi.py). The [PostgreSQL test](../supabase/tests/workspace.test.mjs) runs the full schema twice using PGlite and pgvector with simulated Supabase identity and storage objects. It uses a temporary database and requires no provider credentials.

```bash
npm run test --workspace=frontend
(cd backend && python -m pytest -v)
npm --prefix supabase/tests ci
npm --prefix supabase/tests test
```

For a local smoke test, start the app without Supabase. Run this in the browser console on its own origin. It uses the seeded workspace and prints only status codes. Expect `200`, `200`, `200` and `401`.

```js
const localAuth = (action) => fetch("/api/auth/local", {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
  body: JSON.stringify({ action }),
})
console.log((await localAuth("demo")).status)
console.log((await fetch("/api/v1/jobs")).status)
console.log((await localAuth("logout")).status)
console.log((await fetch("/api/v1/jobs")).status)
```

See also [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [Supabase user verification](https://supabase.com/docs/reference/python/auth-getuser) and [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
