import crypto from "node:crypto";
import type { AuthenticatedEmployer } from "@/lib/server/supabase-backend";
import { getMemoryStore } from "@/lib/server/store";

export const LOCAL_SESSION_COOKIE = "veltrix_local_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface LocalSessionPayload {
  employer_id: string;
  actor_user_id: string;
  email: string;
  company_name: string;
  role: "owner" | "recruiter" | "reviewer";
  exp: number;
}

declare global {
  var __veltrixSessionSecret: string | undefined;
}

function getSessionSecret(): string {
  const configured = process.env.LOCAL_SESSION_SECRET?.trim();
  if (configured) return configured;
  if (!globalThis.__veltrixSessionSecret) {
    globalThis.__veltrixSessionSecret = crypto.randomBytes(32).toString("hex");
  }
  return globalThis.__veltrixSessionSecret;
}

export function hashLocalPassword(
  password: string,
  existingSalt?: string
): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

export function verifyLocalPassword(
  password: string,
  salt: string,
  expectedHash: string
): boolean {
  const computed = crypto.scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signLocalSessionToken(
  payload: Omit<LocalSessionPayload, "exp">
): string {
  const fullPayload: LocalSessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyLocalSessionToken(
  token: string | null | undefined
): LocalSessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as LocalSessionPayload;
    if (!parsed.employer_id || !parsed.email || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractCookieValue(
  cookieHeader: string | null | undefined,
  cookieName: string
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === cookieName) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function authenticateEmployerLocal(
  authHeader: string | null,
  cookieHeader?: string | null
): AuthenticatedEmployer | null {
  let token: string | null = null;
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    token = extractCookieValue(cookieHeader, LOCAL_SESSION_COOKIE);
  }
  const session = verifyLocalSessionToken(token);
  if (!session) return null;

  const store = getMemoryStore();
  let emp = store.employers.get(session.employer_id);
  if (!emp) {
    emp = {
      id: session.employer_id,
      company_name: session.company_name,
      email: session.email,
      plan_tier: "free_pilot",
      max_screenings: 15,
      screenings_used: 0,
      calendly_url: null,
    };
    store.employers.set(emp.id, emp);
  }

  return {
    id: emp.id,
    actor_user_id: session.actor_user_id,
    actor_email: session.email,
    role: session.role,
    email: emp.email,
    company_name: emp.company_name,
    plan_tier: emp.plan_tier,
    max_screenings: emp.max_screenings,
    screenings_used: emp.screenings_used,
    calendly_url: emp.calendly_url,
  };
}
