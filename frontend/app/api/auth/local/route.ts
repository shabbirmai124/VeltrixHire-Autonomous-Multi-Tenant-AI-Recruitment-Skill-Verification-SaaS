import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  extractCookieValue,
  hashLocalPassword,
  LOCAL_SESSION_COOKIE,
  signLocalSessionToken,
  verifyLocalPassword,
  verifyLocalSessionToken,
} from "@/lib/server/local-auth";
import { DEMO_ACCOUNT_EMAIL, getMemoryStore } from "@/lib/server/store";
import { getSupabaseAdminClient } from "@/lib/server/supabase-backend";

const COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function attachSessionCookie(res: NextResponse, token: string) {
  res.cookies.set(LOCAL_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

export async function GET(req: NextRequest) {
  if (getSupabaseAdminClient()) {
    return NextResponse.json({ authenticated: false, mode: "supabase" });
  }
  const token = extractCookieValue(
    req.headers.get("cookie"),
    LOCAL_SESSION_COOKIE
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

export async function POST(req: NextRequest) {
  if (getSupabaseAdminClient()) {
    return NextResponse.json(
      { detail: "Supabase authentication is active in this environment." },
      { status: 400 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    email?: string;
    password?: string;
    companyName?: string;
  };
  const action = (body.action ?? "").trim();

  if (action === "logout") {
    const res = NextResponse.json({ ok: true });
    res.cookies.set(LOCAL_SESSION_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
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
    attachSessionCookie(res, token);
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
    attachSessionCookie(res, token);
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
    attachSessionCookie(res, token);
    return res;
  }

  return NextResponse.json({ detail: "Unsupported auth action." }, { status: 400 });
}
