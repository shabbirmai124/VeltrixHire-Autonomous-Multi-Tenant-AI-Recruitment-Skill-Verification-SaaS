import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { pythonRequestHeaders } from "@/lib/server/python-headers";
import { isSupabaseConfigured } from "@/lib/config";
import {
  extractLocalSessionToken,
  hashLocalPassword,
  LOCAL_SESSION_COOKIE,
  revokeLocalSessionToken,
  signLocalSessionToken,
  verifyLocalPassword,
  verifyLocalSessionToken,
} from "@/lib/server/local-auth";
import {
  checkSlidingWindowRateLimit,
  extractClientIp,
} from "@/lib/server/rate-limit";
import { DEMO_ACCOUNT_EMAIL, getMemoryStore } from "@/lib/server/store";
import { getSupabaseServerConfig } from "@/lib/server/supabase-backend";

const COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function isHttpsRequest(req: NextRequest): boolean {
  const protoHeader = (req.headers.get("x-forwarded-proto") ?? "").toLowerCase();
  const origin = (req.headers.get("origin") ?? "").toLowerCase();
  const referer = (req.headers.get("referer") ?? "").toLowerCase();
  const host = (
    req.headers.get("x-forwarded-host") ??
    req.headers.get("host") ??
    ""
  ).toLowerCase();

  return (
    req.nextUrl.protocol === "https:" ||
    protoHeader.includes("https") ||
    origin.startsWith("https://") ||
    referer.startsWith("https://") ||
    host.endsWith(".run.app")
  );
}

function isLoopbackHost(host: string): boolean {
  const hostname = host.split(":")[0]?.toLowerCase() ?? "";
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0" ||
    hostname === "[::1]"
  );
}

function attachSessionCookie(req: NextRequest, res: NextResponse, token: string) {
  const secure = isHttpsRequest(req);
  res.cookies.set(LOCAL_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: secure ? "none" : "lax",
    secure,
    partitioned: secure ? true : undefined,
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

function assertLocalAuthCsrf(req: NextRequest): NextResponse | null {
  const xRequestedWith = (req.headers.get("x-requested-with") ?? "").toLowerCase();
  const origin = req.headers.get("origin");
  const forwardedHost = (req.headers.get("x-forwarded-host") ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const rawHost = (req.headers.get("host") ?? "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const expectedHost = forwardedHost || rawHost;

  let originMatches = false;
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") {
        return NextResponse.json(
          { detail: "Invalid Origin protocol." },
          { status: 403 }
        );
      }
      const originHost = parsedOrigin.host.toLowerCase();
      originMatches = Boolean(expectedHost && originHost === expectedHost);

      if (!originMatches) {
        const proxyRewroteToLoopback = isLoopbackHost(expectedHost);
        if (!proxyRewroteToLoopback || xRequestedWith !== "xmlhttprequest") {
          return NextResponse.json(
            { detail: "Cross-origin authentication request rejected." },
            { status: 403 }
          );
        }
      }
    } catch {
      return NextResponse.json(
        { detail: "Invalid Origin header." },
        { status: 403 }
      );
    }
  }

  if (xRequestedWith !== "xmlhttprequest" && !originMatches) {
    return NextResponse.json(
      { detail: "Missing CSRF header or matching Origin." },
      { status: 403 }
    );
  }
  return null;
}

async function proxyToPythonAuth(
  req: NextRequest,
  rawBody?: string
): Promise<NextResponse | null> {
  const baseUrl = process.env.PYTHON_BACKEND_URL?.trim().replace(/\/+$/, "");
  if (!baseUrl) {
    return null;
  }

  const upstream = await fetch(`${baseUrl}/api/auth/local`, {
    method: req.method,
    headers: pythonRequestHeaders(req.headers),
    redirect: "error",
    body: req.method === "GET" ? undefined : rawBody,
    cache: "no-store",
  });

  const respHeaders = new Headers();
  for (const h of ["content-type", "set-cookie", "retry-after"]) {
    const val = upstream.headers.get(h);
    if (val) respHeaders.set(h, val);
  }
  const buf = await upstream.arrayBuffer();
  return new NextResponse(buf, { status: upstream.status, headers: respHeaders });
}

async function readSession(req: NextRequest) {
  if (isSupabaseConfigured() || getSupabaseServerConfig()) {
    return NextResponse.json({ authenticated: false, mode: "supabase" });
  }
  const proxied = await proxyToPythonAuth(req);
  if (proxied) return proxied;
  const token = extractLocalSessionToken(
    req.headers.get("authorization"),
    req.headers.get("cookie")
  );
  const payload = verifyLocalSessionToken(token);
  if (!payload) {
    return NextResponse.json({ authenticated: false, mode: "local" });
  }
  return NextResponse.json({
    authenticated: true,
    mode: "local",
    employer: {
      id: payload.employer_id,
      email: payload.email,
      company_name: payload.company_name,
      role: payload.role,
    },
  });
}

async function changeSession(req: NextRequest) {
  const csrfFailure = assertLocalAuthCsrf(req);
  if (csrfFailure) return csrfFailure;

  const rawBody = await req.text().catch(() => "");

  let body: {
    action?: string;
    email?: string;
    password?: string;
    companyName?: string;
  } = {};
  try {
    body = rawBody ? (JSON.parse(rawBody) as typeof body) : {};
  } catch {
    body = {};
  }
  if (
    !body || typeof body.action !== "string" ||
    (body.email != null && typeof body.email !== "string") ||
    (body.password != null && typeof body.password !== "string") ||
    (body.companyName != null && typeof body.companyName !== "string")
  ) {
    return NextResponse.json({ detail: "Invalid authentication request." }, { status: 400 });
  }
  const action = body.action.trim();

  if (action === "password_reset") {
    const ip = extractClientIp(req.headers);
    const limit = checkSlidingWindowRateLimit(`pwreset:${ip}`, 3, 3_600_000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          detail: `Too many password reset requests. Try again in ${limit.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (isSupabaseConfigured() || getSupabaseServerConfig()) {
    return NextResponse.json(
      { detail: "Supabase authentication is active in this environment." },
      { status: 400 }
    );
  }

  const proxied = await proxyToPythonAuth(req, rawBody);
  if (proxied) return proxied;

  if (action === "login" || action === "signup" || action === "demo") {
    const ip = extractClientIp(req.headers);
    const limit = checkSlidingWindowRateLimit(`auth:${ip}`, 5, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          detail: `Too many authentication attempts. Try again in ${limit.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }
  }

  if (action === "logout") {
    const activeToken = extractLocalSessionToken(
      req.headers.get("authorization"),
      req.headers.get("cookie")
    );
    revokeLocalSessionToken(activeToken);
    const res = NextResponse.json({ ok: true });
    const secure = isHttpsRequest(req);
    res.cookies.set(LOCAL_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: secure ? "none" : "lax",
      secure,
      partitioned: secure ? true : undefined,
      path: "/",
      maxAge: 0,
    });
    return res;
  }

  const store = getMemoryStore();

  if (action === "demo") {
    const demoAccount = store.accounts.get(DEMO_ACCOUNT_EMAIL);
    if (!demoAccount) {
      return NextResponse.json(
        { detail: "Demo workspace account unavailable." },
        { status: 500 }
      );
    }
    const token = signLocalSessionToken({
      employer_id: demoAccount.employer_id,
      actor_user_id: demoAccount.id,
      email: demoAccount.email,
      company_name: demoAccount.company_name,
      role: demoAccount.role,
    });
    const res = NextResponse.json({
      ok: true,
      employer: {
        id: demoAccount.employer_id,
        email: demoAccount.email,
        company_name: demoAccount.company_name,
        role: demoAccount.role,
      },
    });
    attachSessionCookie(req, res, token);
    return res;
  }

  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";

  if (!email.includes("@") || password.length < 6) {
    return NextResponse.json(
      {
        detail:
          "Enter a valid work email and a password of at least 6 characters.",
      },
      { status: 400 }
    );
  }

  if (action === "signup") {
    if (store.accounts.has(email)) {
      return NextResponse.json(
        {
          detail:
            "An employer account with this email already exists. Please sign in instead.",
        },
        { status: 409 }
      );
    }
    const companyName = (body.companyName ?? "").trim() || "My Company";
    const employerId = crypto.randomUUID();
    const { salt, hash } = hashLocalPassword(password);

    store.employers.set(employerId, {
      id: employerId,
      company_name: companyName,
      email,
      plan_tier: "free_pilot",
      max_screenings: 15,
      screenings_used: 0,
      calendly_url: null,
    });

    store.accounts.set(email, {
      id: employerId,
      employer_id: employerId,
      email,
      company_name: companyName,
      role: "owner",
      password_salt: salt,
      password_hash: hash,
      created_at: new Date().toISOString(),
    });

    const token = signLocalSessionToken({
      employer_id: employerId,
      actor_user_id: employerId,
      email,
      company_name: companyName,
      role: "owner",
    });

    const res = NextResponse.json(
      {
        ok: true,
        employer: {
          id: employerId,
          email,
          company_name: companyName,
          role: "owner",
        },
      },
      { status: 201 }
    );
    attachSessionCookie(req, res, token);
    return res;
  }

  if (action === "login") {
    const account = store.accounts.get(email);
    if (
      !account ||
      !verifyLocalPassword(password, account.password_salt, account.password_hash)
    ) {
      return NextResponse.json(
        { detail: "Invalid work email or password." },
        { status: 401 }
      );
    }

    const token = signLocalSessionToken({
      employer_id: account.employer_id,
      actor_user_id: account.id,
      email: account.email,
      company_name: account.company_name,
      role: account.role,
    });

    const res = NextResponse.json({
      ok: true,
      employer: {
        id: account.employer_id,
        email: account.email,
        company_name: account.company_name,
        role: account.role,
      },
    });
    attachSessionCookie(req, res, token);
    return res;
  }

  return NextResponse.json({ detail: "Unsupported auth action." }, { status: 400 });
}

function preventCaching(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function GET(req: NextRequest) {
  return preventCaching(await readSession(req));
}

export async function POST(req: NextRequest) {
  return preventCaching(await changeSession(req));
}
