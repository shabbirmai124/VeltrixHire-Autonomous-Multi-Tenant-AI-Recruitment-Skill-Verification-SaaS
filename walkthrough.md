# Security Summary

**Reviewed Files**: 42
**Issues Resolved**: 14

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Demo Password | `backend/app/services/demo_data.py` | 10 | The demo account password was stored as a string literal in source code. | Medium | Fixed | Loaded `DEMO_ACCOUNT_PASSWORD` from the environment with a per-process random fallback (`secrets.token_hex(16)`), matching the frontend store. |
| Hardcoded Signing Key Fallback | `backend/app/core/config.py` | 96 | Local HMAC session signing fell back to a static hardcoded string literal. | High | Fixed | Generated an ephemeral 256-bit runtime secret in development and enforced an explicit 32+ character `LOCAL_SESSION_SECRET` (or `SUPABASE_SERVICE_ROLE_KEY`) when `ENVIRONMENT=production`. |
| Exposed Credentials in Docs | `README.md` | 230 | Setup docs contained the literal demo password and lacked a secret-rotation warning for git history. | Low | Fixed | Removed the hardcoded password from `README.md` and added a Security & Secret Rotation Notice advising immediate rotation of any previously committed secrets. |
| Session Token in `sessionStorage` | `frontend/lib/api.ts`, `frontend/components/AuthForm.tsx`, `frontend/components/LocalDashboardGate.tsx`, `frontend/components/SignOutButton.tsx`, `frontend/app/api/auth/local/route.ts` | 15 | Raw signed session tokens were returned in JSON responses and stored in `window.sessionStorage`, making them readable by any JavaScript running on the page. | High | Fixed | Removed raw token output from `/api/auth/local` JSON responses and removed `sessionStorage` token storage; browser auth now relies exclusively on `HttpOnly` signed cookies (`credentials: "include"`) and clears legacy `sessionStorage` keys. |
| Missing Token Revocation on Logout | `frontend/lib/server/local-auth.ts`, `backend/app/core/security.py`, `frontend/app/api/auth/local/route.ts`, `backend/app/routers/workspace.py` | 54 | Signed local session tokens remained valid until their 7-day expiry even after signing out or deleting a workspace. | High | Fixed | Added unique `jti` token IDs, a server-side token revocation registry (`revokeLocalSessionToken` / `revoke_local_session_token`), and deleted-workspace tracking invoked on logout and account deletion. |
| Missing User Account Deletion Flow | `frontend/lib/server/handlers.ts`, `frontend/app/api/v1/[...path]/route.ts`, `backend/app/routers/workspace.py`, `frontend/app/dashboard/team/page.tsx` | 3768 | Employers had no self-service way to delete their workspace, credentials, candidate applications, or personal data. | Medium | Fixed | Implemented owner-only `DELETE /api/v1/account` in both backends (cascading jobs, applications, assessments, notes, resumes, team members, audit logs, and auth credentials, plus revoking the session token) and added an inline two-step deletion UI in Team Settings. |
| Missing Security Headers & Strict CORS | `frontend/next.config.ts`, `backend/app/main.py` | 25 | Responses lacked `Strict-Transport-Security` and `Content-Security-Policy`; FastAPI allowed `allow_methods=["*"]` and `allow_headers=["*"]` and left Swagger docs active in production. | Medium | Fixed | Added `Strict-Transport-Security` (1-year max-age) and `Content-Security-Policy` (with an explicit AI Studio `frame-ancestors` allowlist instead of blocking preview embedding), tightened CORS methods/headers, and disabled `/docs`/`/redoc` in production. |
| Weak Auth & Password Reset Rate Limits | `frontend/app/api/auth/local/route.ts`, `backend/app/routers/workspace.py`, `frontend/app/forgot-password/page.tsx` | 213 | Next.js local auth allowed 20 attempts/min (and didn't limit demo sign-in), FastAPI local auth had no rate limiting, and password reset lacked a 3/hour per-IP server guard. | High | Fixed | Tightened login/signup/demo rate limiting to 5 requests/minute per IP across both backends and added a 3 requests/hour per-IP `password_reset` rate-limit guard wired into `/forgot-password`. |
| Missing Error Correlation IDs | `frontend/lib/server/handlers.ts`, `frontend/app/api/v1/[...path]/route.ts`, `backend/app/main.py` | 3775 | Unhandled 500 errors did not return a correlation ID for tracing server logs without exposing internal stack details. | Low | Fixed | Added `crypto.randomUUID()` / `uuid.uuid4()` `correlation_id` values to all unhandled 500 JSON responses while keeping exception names in server-side logs only. |
| Health Endpoint Topology Exposure | `frontend/app/api/health/route.ts`, `frontend/lib/server/health.ts`, `backend/app/routers/public.py` | 29 | Public `/api/health` forwarded raw network error strings (`err.message`), internal `NEXT_PUBLIC_API_URL`, and runtime `environment` flags to unauthenticated callers. | Low | Fixed | Replaced upstream error details with `"Backend service unreachable"`, swapped the raw backend URL for `"integrated"` / `"external"`, and omitted runtime environment strings. |
| Unvalidated Billing Payment Method | `frontend/lib/server/handlers.ts`, `backend/app/routers/workspace.py` | 3282 | Upgrade submissions accepted arbitrary `payment_method` strings and unbounded text fields. | Medium | Fixed | Enforced an explicit allowlist (`bkash`, `nagad`, `bank_transfer`, `stripe`) returning HTTP 400 on invalid methods and bounded `contact_phone`, `transaction_reference`, and `notes` lengths. |
| Permissive Cookie `SameSite` in FastAPI | `backend/app/routers/workspace.py` | 102 | FastAPI always set `samesite="lax"` without `secure` over HTTPS reverse proxies. | Medium | Fixed | Added `_is_https_request` detection so HTTPS responses set `httponly=True`, `secure=True`, `samesite="none"` cleanly inside cross-site preview frames. |
| Unscoped Vector Search SQL Function | `supabase/schema.sql` | 269 | `match_applications_for_job` filtered by `target_job_id` without explicitly checking tenant ownership or bounding `match_limit`. | Medium | Fixed | Joined `public.jobs` inside `match_applications_for_job` to enforce `public.is_workspace_member(j.employer_id)` (or `service_role`) and clamped `match_limit` to `1..50`. |
| Unsanitized `mailto:` Email Interpolation | `frontend/components/CandidateDrawer.tsx` | 239 | `candidate_email` was interpolated directly into a `mailto:` href before query parameters. | Low | Fixed | Stripped header/query delimiter characters and URI-encoded the email address in the `mailto:` href. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Environment Secrets & Git Ignore | `.gitignore`, `.env.example`, `frontend/lib/server/store.ts` | `.env` and `.env.*` are excluded from git; `.env.example` contains only blank variable keys; `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `E2B_API_KEY`, and `RESEND_API_KEY` remain strictly server-side (`NEXT_PUBLIC_*` only holds the Supabase URL and anon key with RLS enabled on all 9 tables). |
| Password Hashing | `frontend/lib/server/local-auth.ts`, `backend/app/core/security.py` | Local employer passwords use `scrypt` with a 16-byte random salt and 64-byte derived key verified via constant-time `timingSafeEqual` / `hmac.compare_digest`. |
| Multi-Tenant Ownership & RBAC | `frontend/lib/server/handlers.ts`, `backend/app/services/auth_dep.py`, `supabase/schema.sql` | Every dashboard endpoint derives the workspace from the verified session (`employer.id`), verifies job/application ownership (`403` on mismatch), and enforces `owner` / `recruiter` / `reviewer` permissions server-side. |
| SQL & XSS & File Upload Isolation | `supabase/schema.sql`, `frontend/lib/server/pdf.ts`, `backend/app/services/pdf_parser.py`, `frontend/lib/url.ts`, `frontend/lib/server/sandbox.ts`, `backend/app/services/sandbox_runner.py` | Supabase queries use parameterized PostgREST builders; all React text renders with JSX escaping and external URLs are filtered to `http:`/`https:`; CSV exports neutralize spreadsheet formulas (`=`, `+`, `-`, `@`); uploads enforce MIME + magic bytes (`%PDF-` / `PK`) + 5 MB cap into private buckets with 60s signed URLs; Python sandbox validates AST rules with CPU/memory limits. |
| AI Prompt Injection Guardrails | `frontend/lib/server/ai.ts`, `backend/app/services/ai_engine.py` | Untrusted candidate resumes and answers are wrapped in delimiter tags (`<untrusted_candidate_cv>`, `<untrusted_candidate_answers>`) with explicit system instructions to ignore embedded directives. |
| Cross-Site Mutation Protection | `frontend/app/api/auth/local/route.ts`, `frontend/app/api/v1/[...path]/route.ts`, `backend/app/core/security.py` | Cookie-authenticated state mutations require matching `Origin`/`Host` or an explicit `X-Requested-With: XMLHttpRequest` custom header and reject non-HTTP(S) origins. |

---

## PoC Verification

### 1. Replay of Signed Session Token After Logout or Account Deletion
#### Summary
| Field | Value |
|---|---|
| Issue Type | Revoked / Deleted Session Token Replay |
| Impact | High |
| Affected File | `frontend/lib/server/local-auth.ts:116-163`, `backend/app/core/security.py:131-185` |
| Test Scenario | Sign in, capture the signed session token, invoke `logout` or `DELETE /api/v1/account`, then replay the captured token against `GET /api/v1/jobs`. |

#### How It Was Fixed
Every issued token includes a random `jti` UUID. Both `POST /api/auth/local` (`action: "logout"`) and `DELETE /api/v1/account` record the token's `jti` in the revocation registry (`revokeLocalSessionToken` / `revoke_local_session_token`), and account deletion records the workspace ID in the deleted-employer set before clearing the cookie.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client sends `GET /api/v1/jobs` carrying a captured cookie from a logged-out or deleted session. | Token extracted from `Cookie` header |
| 2 | `verifyLocalSessionToken` (`frontend/lib/server/local-auth.ts:116-149`) checks HMAC signature and `exp`, then checks `getRevokedTokenMap().has(parsed.jti)` and `getDeletedEmployerSet().has(parsed.employer_id)`. | Revoked `jti` or deleted `employer_id` matches |
| 3 | `verifyLocalSessionToken` returns `null`, causing `authenticateEmployer` (`handlers.ts:182-187`) to throw `HttpError(401)`. | **Handled Safely (HTTP 401 Unauthorized)** |

#### Conclusion
**Fix Verified** - Previously issued session cookies cannot be replayed after sign-out or workspace deletion.

---

### 2. Brute-Force Login and Password Reset Flooding
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing / Permissive Auth Rate Limits |
| Impact | High |
| Affected File | `frontend/app/api/auth/local/route.ts:209-250`, `backend/app/routers/workspace.py:92-128`, `frontend/app/forgot-password/page.tsx:27-46` |
| Test Scenario | Send 6 rapid `POST /api/auth/local` (`login`/`demo`) requests or 4 `password_reset` requests within the same window from one IP. |

#### How It Was Fixed
Authentication actions (`login`, `signup`, `demo`) enforce a 5-requests-per-60-seconds sliding window per client IP in both Next.js and FastAPI, while `password_reset` enforces 3 requests per 3,600 seconds before invoking Supabase password recovery.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | The 6th `login` request within 60s enters `POST /api/auth/local` (`route.ts:236-249`) with `X-Requested-With: XMLHttpRequest`. | Request reaches auth rate limiter |
| 2 | `checkSlidingWindowRateLimit("auth:" + ip, 5, 60_000)` finds 5 active timestamps inside the 60s window and sets `allowed = false` with `retryAfterSeconds`. | Threshold exceeded |
| 3 | Route immediately returns HTTP `429` with `Retry-After` header before password hashing or account lookup runs. | **Handled Safely (HTTP 429 Too Many Requests)** |

#### Conclusion
**Fix Verified** - Rapid credential guessing, demo session spam, and password-reset floods are blocked server-side.

---

### 3. Arbitrary Billing `payment_method` Injection & Unbounded Fields
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Payment Input |
| Impact | Medium |
| Affected File | `frontend/lib/server/handlers.ts:3270-3321`, `backend/app/routers/workspace.py:591-614` |
| Test Scenario | Submit `POST /api/v1/billing/upgrade-request` with `{"payment_method": "crypto_invalid", "contact_phone": "+15550109999"}`. |

#### How It Was Fixed
Both backends validate `payment_method` against the explicit allowlist `{"bkash", "nagad", "bank_transfer", "stripe"}` and bound string lengths (`contact_phone` <= 32, `transaction_reference` <= 80, `notes` <= 500) before storing or inserting into Supabase.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Owner submits `POST /api/v1/billing/upgrade-request` with `payment_method: "crypto_invalid"`. | Enters `handleBillingUpgradeRequest` |
| 2 | `VALID_PAYMENT_METHODS.has(paymentMethod)` (`handlers.ts:3290`) evaluates to `false`. | Validation rejects unapproved method |
| 3 | Throws `HttpError(400, "Invalid payment method...")` before any database or memory write occurs. | **Handled Safely (HTTP 400 Bad Request)** |

#### Conclusion
**Fix Verified** - Unrecognized payment methods cannot bypass input validation or trigger downstream database constraint errors.

---

### 4. Cross-Tenant Vector Similarity RPC Invocation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Explicit Ownership Guard in SQL RPC |
| Impact | Medium |
| Affected File | `supabase/schema.sql:269-306` |
| Test Scenario | Call `match_applications_for_job(other_tenant_job_id, vec, 5000)` from an unauthorized session. |

#### How It Was Fixed
`match_applications_for_job` now joins `public.jobs` on `j.id = a.job_id`, requires `public.is_workspace_member(j.employer_id)` (or `service_role`), and clamps `match_limit` between `1` and `50`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Caller passes `target_job_id` belonging to another tenant and `match_limit = 5000`. | Enters `match_applications_for_job` |
| 2 | `WHERE` clause evaluates `public.is_workspace_member(j.employer_id)` (`false`) alongside `current_setting('role', true) = 'service_role'` (`false`). | Row predicate filters out all rows |
| 3 | Query returns zero rows and any authorized query is bounded by `least(greatest(..., 1), 50)`. | **Handled Safely (Zero Rows Returned)** |

#### Conclusion
**Fix Verified** - Vector similarity RPC enforces tenant isolation and bounded result sizes directly in SQL.

---

### 5. Self-Service Workspace & Personal Data Deletion
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Account Deletion Flow |
| Impact | Medium |
| Affected File | `frontend/lib/server/handlers.ts:3768-3855`, `frontend/app/api/v1/[...path]/route.ts:525-540`, `backend/app/routers/workspace.py:765-805`, `frontend/app/dashboard/team/page.tsx:159-183` |
| Test Scenario | Workspace owner clicks **Delete workspace -> Confirm permanent delete** (or reviewer attempts `DELETE /api/v1/account`). |

#### How It Was Fixed
Added `DELETE /api/v1/account` requiring the `owner` role (`403` for non-owners). It removes the employer record, login credentials, jobs, applications, assessments, notes, resumes, team members, and audit logs, revokes the active session token, and clears the session cookie.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-owner (`reviewer`) sends `DELETE /api/v1/account` -> `requireRole(employer, "owner")` throws `403`. | Non-owner blocked |
| 2 | Owner confirms deletion -> `handleDeleteAccount` purges workspace records, candidate applications/resumes, and owner credentials, calls `markEmployerDeleted` and `revokeLocalSessionToken`. | Tenant PII & credentials removed |
| 3 | Route deletes `veltrix_local_session` cookie (`maxAge: 0`) and UI redirects to `/signup`. | **Handled Safely (Data Erased & Session Terminated)** |

#### Conclusion
**Fix Verified** - Only workspace owners can delete the workspace and all stored personal data, immediately invalidating all sessions.
