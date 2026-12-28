import crypto from "node:crypto";
import { AuthHttpError, type AuthenticatedEmployer } from "@/lib/server/supabase-backend";
import { getMemoryStore } from "@/lib/server/store";

export const LOCAL_SESSION_COOKIE = "veltrix_local_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface LocalSessionPayload {
  jti: string;
  employer_id: string;
  actor_user_id: string;
  email: string;
  company_name: string;
  role: "owner" | "recruiter" | "reviewer";
  exp: number;
}

declare global {
  var __veltrixSessionSecret: string | undefined;
  var __veltrixRevokedTokens: Map<string, number> | undefined;
  var __veltrixDeletedEmployers: Set<string> | undefined;
}

function getRevokedTokenMap(): Map<string, number> {
  if (!globalThis.__veltrixRevokedTokens) {
    globalThis.__veltrixRevokedTokens = new Map<string, number>();
  }
  return globalThis.__veltrixRevokedTokens;
}

function getDeletedEmployerSet(): Set<string> {
  if (!globalThis.__veltrixDeletedEmployers) {
    globalThis.__veltrixDeletedEmployers = new Set<string>();
  }
  return globalThis.__veltrixDeletedEmployers;
}

export function markEmployerDeleted(employerId: string): void {
  if (employerId) {
    getDeletedEmployerSet().add(employerId);
  }
}

export function clearDeletedEmployerMarker(employerId: string): void {
  if (employerId) {
    getDeletedEmployerSet().delete(employerId);
  }
}

function pruneRevokedTokens(nowMs = Date.now()): void {
  const revoked = getRevokedTokenMap();
  if (revoked.size <= 500) return;
  for (const [jti, exp] of revoked.entries()) {
    if (exp <= nowMs) {
      revoked.delete(jti);
    }
  }
}

function getSessionSecret(): string {
  const configured = process.env.LOCAL_SESSION_SECRET?.trim();
  const isProdEnv = process.env.ENVIRONMENT?.trim().toLowerCase() === "production";
  const hasSupabase = Boolean(
    process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );

  if (configured) {
    if (isProdEnv && configured.length < 32) {
      throw new AuthHttpError(
        500,
        "LOCAL_SESSION_SECRET must be at least 32 characters in production."
      );
    }
    return configured;
  }

  if (isProdEnv && !hasSupabase) {
    throw new AuthHttpError(
      500,
      "LOCAL_SESSION_SECRET is required when ENVIRONMENT=production without Supabase."
    );
  }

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
  payload: Omit<LocalSessionPayload, "exp" | "jti">
): string {
  clearDeletedEmployerMarker(payload.employer_id);
  const fullPayload: LocalSessionPayload = {
    ...payload,
    jti: crypto.randomUUID(),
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
    const nowMs = Date.now();
    if (
      !parsed.employer_id || !parsed.email || !parsed.jti ||
      !Number.isSafeInteger(parsed.exp) ||
      parsed.exp <= nowMs || parsed.exp > nowMs + SESSION_TTL_MS
    ) {
      return null;
    }
    if (getRevokedTokenMap().has(parsed.jti)) {
      return null;
    }
    if (getDeletedEmployerSet().has(parsed.employer_id)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function revokeLocalSessionToken(
  token: string | null | undefined
): boolean {
  const payload = verifyLocalSessionToken(token);
  if (!payload) return false;
  pruneRevokedTokens();
  getRevokedTokenMap().set(payload.jti, payload.exp);
  return true;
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
      try {
        return decodeURIComponent(pair.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function extractLocalSessionToken(
  authHeader: string | null,
  cookieHeader?: string | null
): string | null {
  if (authHeader !== null) {
    if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
    return authHeader.slice(7).trim() || null;
  }
  return extractCookieValue(cookieHeader, LOCAL_SESSION_COOKIE);
}

export function authenticateEmployerLocal(
  authHeader: string | null,
  cookieHeader?: string | null
): AuthenticatedEmployer | null {
  const token = extractLocalSessionToken(authHeader, cookieHeader);
  const session = verifyLocalSessionToken(token);
  if (!session) return null;

  const store = getMemoryStore();
  let emp = store.employers.get(session.employer_id);
  if (!emp) {
    if (getDeletedEmployerSet().has(session.employer_id)) {
      return null;
    }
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
