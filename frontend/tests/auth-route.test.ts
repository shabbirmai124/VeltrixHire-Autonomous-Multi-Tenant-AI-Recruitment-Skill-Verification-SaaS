import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/auth/local/route";
import { handleListEmployerJobs, HttpError } from "@/lib/server/handlers";
import { LOCAL_SESSION_COOKIE, verifyLocalSessionToken } from "@/lib/server/local-auth";
import { pythonRequestHeaders } from "@/lib/server/python-headers";
import { resetRateLimitStore } from "@/lib/server/rate-limit";
import { resetMemoryStore } from "@/lib/server/store";

const url = "https://workspace.example/api/auth/local";

function request(action?: string, cookie = "", authorization?: string) {
  const headers = new Headers({ host: "workspace.example", cookie });
  if (authorization !== undefined) headers.set("Authorization", authorization);
  if (action) headers.set("Origin", "https://workspace.example");
  return new NextRequest(url, {
    method: action ? "POST" : "GET",
    headers,
    body: action ? JSON.stringify({ action }) : undefined,
  });
}

describe("local session boundary", () => {
  beforeEach(() => {
    resetMemoryStore();
    resetRateLimitStore();
  });

  it("issues only an HttpOnly cookie and revokes it on logout", async () => {
    const login = await POST(request("demo"));
    assert.equal(login.status, 200);
    assert.equal(login.headers.get("cache-control"), "no-store");
    const session = login.cookies.get(LOCAL_SESSION_COOKIE);
    assert.ok(session?.httpOnly && session.secure);
    assert.equal(session.maxAge, 7 * 24 * 60 * 60);
    assert.equal("token" in await login.json(), false);
    const cookie = `${LOCAL_SESSION_COOKIE}=${session.value}`;
    const current = await GET(request(undefined, cookie));
    assert.equal(current.headers.get("cache-control"), "no-store");
    assert.equal((await current.json()).authenticated, true);
    for (const auth of ["Bearer invalid", "Bearer ", "Basic invalid"]) {
      const result = await GET(request(undefined, cookie, auth));
      assert.equal((await result.json()).authenticated, false);
      await assert.rejects(handleListEmployerJobs(auth, cookie), (err: unknown) =>
        err instanceof HttpError && err.status === 401);
    }
    const logout = await POST(request("logout", cookie));
    assert.equal(logout.cookies.get(LOCAL_SESSION_COOKIE)?.maxAge, 0);
    assert.equal(verifyLocalSessionToken(session.value), null);
  });

  it("handles malformed credentials without echoing the input", async () => {
    const response = await POST(new NextRequest(url, {
      method: "POST",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({ action: "login", password: ["sensitive-input"] }),
    }));
    assert.equal(response.status, 400);
    assert.doesNotMatch(await response.text(), /sensitive-input/);
    const invalid = await GET(request(undefined, `${LOCAL_SESSION_COOKIE}=%zz`));
    assert.equal((await invalid.json()).authenticated, false);
  });

  it("keeps Supabase session cookies out of forwarded requests", () => {
    const local = `${LOCAL_SESSION_COOKIE}=sample`;
    const headers = new Headers({
      host: "workspace.example",
      cookie: `sb-project-auth-token=private; ${local}; preference=foo`,
    });
    const forwarded = pythonRequestHeaders(headers);
    assert.equal(forwarded.get("cookie"), local);
    assert.equal(forwarded.get("x-forwarded-host"), "workspace.example");
    headers.set("Authorization", "Bearer access-token");
    const cloud = pythonRequestHeaders(headers);
    assert.equal(cloud.get("authorization"), "Bearer access-token");
    assert.equal(cloud.has("cookie"), false);
  });

  it("disables local sessions when only the Supabase browser client is configured", async () => {
    const res = await POST(request("demo"));
    const cookie = `${LOCAL_SESSION_COOKIE}=${res.cookies.get(LOCAL_SESSION_COOKIE)!.value}`;
    const original = process.env;
    try {
      process.env = {
        ...original,
        NEXT_PUBLIC_SUPABASE_URL: "https://project.example",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-key",
      };
      const status = await GET(request(undefined, cookie));
      assert.deepEqual(await status.json(), { mode: "supabase", authenticated: false });
      assert.equal((await POST(request("demo"))).status, 400);
      await assert.rejects(handleListEmployerJobs(null, cookie), (err: unknown) =>
        err instanceof HttpError && err.status === 503);
    } finally {
      process.env = original;
    }
  });
});
