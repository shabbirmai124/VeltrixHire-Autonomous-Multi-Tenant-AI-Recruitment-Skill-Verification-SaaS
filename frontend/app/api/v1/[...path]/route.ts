import { productionUnavailable } from "@/lib/server/production";
import { NextResponse, type NextRequest } from "next/server";
import {
  handleAddNote,
  handleAnalyticsOverview,
  handleApplyToJob,
  handleBillingStatus,
  handleBillingUpgradeRequest,
  handleBulkUpdateStage,
  handleCreateJob,
  handleDeleteAccount,
  handleDeleteJob,
  handleDemoJob,
  handleDemoWorkspace,
  handleExportAuditCsv,
  handleExportCsv,
  handleGetAssessment,
  handleGetPublicJob,
  handleGetTeamSettings,
  handleHealth,
  handleInviteTeamMember,
  handleJobLeaderboard,
  handleListAuditLogs,
  handleListCandidates,
  handleListEmployerJobs,
  handleListNotes,
  handleListPublicJobs,
  handleListTeamMembers,
  handlePolishJob,
  handleRemoveTeamMember,
  handleResumeSignedUrl,
  handleRunCode,
  handleSemanticSearch,
  handleStartAssessment,
  handleSubmitAssessment,
  handleTelemetry,
  handleUpdateJob,
  handleUpdateStage,
  handleUpdateTeamMemberRole,
  handleUpdateTeamSettings,
  HttpError,
  mapErrorToResponse,
} from "@/lib/server/handlers";
import { LOCAL_SESSION_COOKIE } from "@/lib/server/local-auth";
import {
  checkSlidingWindowRateLimit,
  extractClientIp,
} from "@/lib/server/rate-limit";
import type { ApplicationStage } from "@/lib/types";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

function errorJson(err: unknown) {
  const { status, detail, correlation_id } = mapErrorToResponse(err);
  return NextResponse.json(
    correlation_id ? { detail, correlation_id } : { detail },
    { status }
  );
}

function enforceRateLimit(
  req: NextRequest,
  bucketPrefix: string,
  maxRequests: number,
  windowMs = 60_000
): NextResponse | null {
  const ip = extractClientIp(req.headers);
  const limit = checkSlidingWindowRateLimit(
    `${bucketPrefix}:${ip}`,
    maxRequests,
    windowMs
  );
  if (!limit.allowed) {
    return NextResponse.json(
      {
        detail: `Rate limit exceeded. Please retry in ${limit.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }
  return null;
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

function assertCookieMutationSafe(req: NextRequest): void {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    return;
  }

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
        throw new HttpError(403, "Invalid Origin protocol.");
      }
      const originHost = parsedOrigin.host.toLowerCase();
      originMatches = Boolean(expectedHost && originHost === expectedHost);
      if (!originMatches) {
        const proxyRewroteToLoopback = isLoopbackHost(expectedHost);
        if (!proxyRewroteToLoopback || xRequestedWith !== "xmlhttprequest") {
          throw new HttpError(403, "Cross-origin state-changing request rejected.");
        }
      }
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(403, "Malformed Origin header.");
    }
  }

  if (xRequestedWith !== "xmlhttprequest" && !originMatches) {
    throw new HttpError(
      403,
      "Missing X-Requested-With header or matching Origin for session mutation."
    );
  }
}

async function maybeProxyToPythonBackend(
  req: NextRequest,
  path: string[]
): Promise<NextResponse | null> {
  if (productionUnavailable() && !["health", "demo"].includes(path[0]))
    throw new HttpError(503, "Production workspace configuration is incomplete.");
  const baseUrl = process.env.PYTHON_BACKEND_URL?.trim().replace(/\/+$/, "");
  if (!baseUrl) {
    return null;
  }

  const targetUrl = new URL(`${baseUrl}/api/v1/${path.join("/")}`);
  req.nextUrl.searchParams.forEach((value, key) => {
    targetUrl.searchParams.append(key, value);
  });

  const forwardHeaders = new Headers();
  const passthroughHeaders = [
    "authorization",
    "cookie",
    "content-type",
    "x-requested-with",
    "origin",
    "x-forwarded-host",
    "host",
  ];
  for (const name of passthroughHeaders) {
    const val = req.headers.get(name);
    if (val) forwardHeaders.set(name, val);
  }

  const init: RequestInit = {
    method: req.method,
    headers: forwardHeaders,
    cache: "no-store",
  };
  if (req.method !== "GET" && req.method !== "HEAD") {
    init.body = await req.arrayBuffer();
  }

  const upstream = await fetch(targetUrl.toString(), init);
  if (upstream.status === 204) {
    return new NextResponse(null, { status: 204 });
  }
  const respHeaders = new Headers();
  for (const h of ["content-type", "content-disposition", "retry-after", "set-cookie"]) {
    const val = upstream.headers.get(h);
    if (val) respHeaders.set(h, val);
  }
  const buf = await upstream.arrayBuffer();
  return new NextResponse(buf, { status: upstream.status, headers: respHeaders });
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const { path } = await context.params;
    const proxied = await maybeProxyToPythonBackend(req, path);
    if (proxied) return proxied;
    const authHeader = req.headers.get("authorization");
    const cookieHeader = req.headers.get("cookie");
    const [p0, p1, p2] = path;

    if (path.length === 1 && p0 === "health") {
      return NextResponse.json(await handleHealth());
    }
    if (path.length === 2 && p0 === "demo" && p1 === "workspace") {
      return NextResponse.json(await handleDemoWorkspace());
    }
    if (path.length === 3 && p0 === "demo" && p1 === "jobs" && p2) {
      return NextResponse.json(await handleDemoJob(p2));
    }
    if (path.length === 2 && p0 === "public" && p1 === "jobs") {
      const q = req.nextUrl.searchParams.get("q");
      const location = req.nextUrl.searchParams.get("location");
      return NextResponse.json(await handleListPublicJobs(q, location));
    }
    if (path.length === 3 && p0 === "public" && p1 === "jobs" && p2) {
      return NextResponse.json(await handleGetPublicJob(p2));
    }
    if (path.length === 1 && p0 === "jobs") {
      return NextResponse.json(
        await handleListEmployerJobs(authHeader, cookieHeader)
      );
    }
    if (path.length === 3 && p0 === "jobs" && p1 && p2 === "leaderboard") {
      return NextResponse.json(
        await handleJobLeaderboard(authHeader, p1, cookieHeader)
      );
    }
    if (path.length === 3 && p0 === "jobs" && p1 && p2 === "export.csv") {
      const csvText = await handleExportCsv(authHeader, p1, cookieHeader);
      const safeId = p1.slice(0, 8).replace(/[^a-zA-Z0-9_-]/g, "");
      const filename = `veltrixhire-${safeId || "role"}-candidates.csv`;
      return new NextResponse(csvText, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (path.length === 1 && p0 === "candidates") {
      const minScoreRaw = req.nextUrl.searchParams.get("min_score");
      const parsedMin = minScoreRaw ? Number(minScoreRaw) : null;
      return NextResponse.json(
        await handleListCandidates(
          authHeader,
          {
            q: req.nextUrl.searchParams.get("q"),
            job_id: req.nextUrl.searchParams.get("job_id"),
            stage: req.nextUrl.searchParams.get("stage"),
            min_score:
              parsedMin !== null && Number.isFinite(parsedMin) ? parsedMin : null,
            integrity: req.nextUrl.searchParams.get("integrity"),
          },
          cookieHeader
        )
      );
    }
    if (path.length === 3 && p0 === "applications" && p1 && p2 === "resume-url") {
      return NextResponse.json(
        await handleResumeSignedUrl(authHeader, p1, cookieHeader)
      );
    }
    if (path.length === 3 && p0 === "applications" && p1 && p2 === "notes") {
      return NextResponse.json(
        await handleListNotes(authHeader, p1, cookieHeader)
      );
    }
    if (path.length === 2 && p0 === "assessments" && p1) {
      return NextResponse.json(await handleGetAssessment(p1));
    }
    if (path.length === 2 && p0 === "analytics" && p1 === "overview") {
      return NextResponse.json(
        await handleAnalyticsOverview(authHeader, cookieHeader)
      );
    }
    if (path.length === 2 && p0 === "billing" && p1 === "status") {
      return NextResponse.json(
        await handleBillingStatus(authHeader, cookieHeader)
      );
    }
    if (path.length === 2 && p0 === "team" && p1 === "settings") {
      return NextResponse.json(
        await handleGetTeamSettings(authHeader, cookieHeader)
      );
    }
    if (path.length === 2 && p0 === "team" && p1 === "members") {
      return NextResponse.json(
        await handleListTeamMembers(authHeader, cookieHeader)
      );
    }
    if (path.length === 1 && p0 === "audit-logs") {
      const action = req.nextUrl.searchParams.get("action");
      return NextResponse.json(
        await handleListAuditLogs(authHeader, action, cookieHeader)
      );
    }
    if (path.length === 2 && p0 === "audit-logs" && p1 === "export.csv") {
      const csvText = await handleExportAuditCsv(authHeader, cookieHeader);
      return new NextResponse(csvText, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="veltrixhire-audit-log.csv"',
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  } catch (err) {
    return errorJson(err);
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { path } = await context.params;
    const proxied = await maybeProxyToPythonBackend(req, path);
    if (proxied) return proxied;
    const authHeader = req.headers.get("authorization");
    const cookieHeader = req.headers.get("cookie");
    const [p0, p1, p2] = path;

    if (path.length === 3 && p0 === "jobs" && p1 && p2 === "apply") {
      const blocked = enforceRateLimit(req, `apply:${p1}`, 15, 60_000);
      if (blocked) return blocked;
      const formData = await req.formData();
      return NextResponse.json(await handleApplyToJob(p1, formData), {
        status: 201,
      });
    }

    const body = (await req.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    if (path.length === 2 && p0 === "jobs" && p1 === "polish") {
      assertCookieMutationSafe(req);
      return NextResponse.json(
        await handlePolishJob(
          authHeader,
          body as Parameters<typeof handlePolishJob>[1],
          cookieHeader
        )
      );
    }
    if (path.length === 1 && p0 === "jobs") {
      assertCookieMutationSafe(req);
      return NextResponse.json(
        await handleCreateJob(
          authHeader,
          body as Parameters<typeof handleCreateJob>[1],
          cookieHeader
        ),
        { status: 201 }
      );
    }
    if (
      path.length === 3 &&
      p0 === "jobs" &&
      p1 &&
      p2 === "semantic-search"
    ) {
      assertCookieMutationSafe(req);
      return NextResponse.json(
        await handleSemanticSearch(
          authHeader,
          p1,
          body as Parameters<typeof handleSemanticSearch>[2],
          cookieHeader
        )
      );
    }
    if (path.length === 2 && p0 === "applications" && p1 === "bulk-stage") {
      assertCookieMutationSafe(req);
      return NextResponse.json(
        await handleBulkUpdateStage(
          authHeader,
          body as Parameters<typeof handleBulkUpdateStage>[1],
          cookieHeader
        )
      );
    }
    if (path.length === 3 && p0 === "applications" && p1 && p2 === "notes") {
      assertCookieMutationSafe(req);
      return NextResponse.json(
        await handleAddNote(authHeader, p1, String(body.note ?? ""), cookieHeader),
        { status: 201 }
      );
    }
    if (path.length === 3 && p0 === "assessments" && p1 && p2 === "start") {
      const blocked = enforceRateLimit(req, `assess-start:${p1}`, 20, 60_000);
      if (blocked) return blocked;
      return NextResponse.json(await handleStartAssessment(p1));
    }
    if (
      path.length === 3 &&
      p0 === "assessments" &&
      p1 &&
      p2 === "telemetry"
    ) {
      const blocked = enforceRateLimit(req, `assess-tel:${p1}`, 60, 60_000);
      if (blocked) return blocked;
      return NextResponse.json(
        await handleTelemetry(
          p1,
          body as Parameters<typeof handleTelemetry>[1]
        )
      );
    }
    if (path.length === 3 && p0 === "assessments" && p1 && p2 === "run-code") {
      const blocked = enforceRateLimit(req, `assess-code:${p1}`, 30, 60_000);
      if (blocked) return blocked;
      return NextResponse.json(
        await handleRunCode(p1, body as Parameters<typeof handleRunCode>[1])
      );
    }
    if (path.length === 3 && p0 === "assessments" && p1 && p2 === "submit") {
      const blocked = enforceRateLimit(req, `assess-sub:${p1}`, 10, 60_000);
      if (blocked) return blocked;
      return NextResponse.json(
        await handleSubmitAssessment(
          p1,
          body as Parameters<typeof handleSubmitAssessment>[1]
        )
      );
    }
    if (path.length === 2 && p0 === "billing" && p1 === "upgrade-request") {
      assertCookieMutationSafe(req);
      return NextResponse.json(
        await handleBillingUpgradeRequest(
          authHeader,
          body as Parameters<typeof handleBillingUpgradeRequest>[1],
          cookieHeader
        ),
        { status: 201 }
      );
    }
    if (path.length === 2 && p0 === "team" && p1 === "invite") {
      assertCookieMutationSafe(req);
      return NextResponse.json(
        await handleInviteTeamMember(
          authHeader,
          body as Parameters<typeof handleInviteTeamMember>[1],
          cookieHeader
        ),
        { status: 201 }
      );
    }

    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  } catch (err) {
    return errorJson(err);
  }
}

export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { path } = await context.params;
    const proxied = await maybeProxyToPythonBackend(req, path);
    if (proxied) return proxied;
    assertCookieMutationSafe(req);
    const authHeader = req.headers.get("authorization");
    const cookieHeader = req.headers.get("cookie");
    const [p0, p1, p2] = path;
    const body = (await req.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    if (path.length === 2 && p0 === "jobs" && p1) {
      return NextResponse.json(
        await handleUpdateJob(
          authHeader,
          p1,
          body as Parameters<typeof handleUpdateJob>[2],
          cookieHeader
        )
      );
    }
    if (path.length === 3 && p0 === "applications" && p1 && p2 === "stage") {
      return NextResponse.json(
        await handleUpdateStage(
          authHeader,
          p1,
          String(body.stage ?? "Applied") as ApplicationStage,
          cookieHeader
        )
      );
    }
    if (path.length === 2 && p0 === "team" && p1 === "settings") {
      return NextResponse.json(
        await handleUpdateTeamSettings(
          authHeader,
          body as Parameters<typeof handleUpdateTeamSettings>[1],
          cookieHeader
        )
      );
    }
    if (path.length === 3 && p0 === "team" && p1 === "members" && p2) {
      return NextResponse.json(
        await handleUpdateTeamMemberRole(
          authHeader,
          p2,
          body as Parameters<typeof handleUpdateTeamMemberRole>[2],
          cookieHeader
        )
      );
    }

    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  } catch (err) {
    return errorJson(err);
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const { path } = await context.params;
    const proxied = await maybeProxyToPythonBackend(req, path);
    if (proxied) return proxied;
    assertCookieMutationSafe(req);
    const authHeader = req.headers.get("authorization");
    const cookieHeader = req.headers.get("cookie");
    const [p0, p1, p2] = path;

    if (path.length === 1 && p0 === "account") {
      const deleted = await handleDeleteAccount(authHeader, cookieHeader);
      const res = NextResponse.json(deleted);
      const proto = (req.headers.get("x-forwarded-proto") ?? "").toLowerCase();
      const secure = req.nextUrl.protocol === "https:" || proto.includes("https");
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
    if (path.length === 2 && p0 === "jobs" && p1) {
      await handleDeleteJob(authHeader, p1, cookieHeader);
      return new NextResponse(null, { status: 204 });
    }
    if (path.length === 3 && p0 === "team" && p1 === "members" && p2) {
      await handleRemoveTeamMember(authHeader, p2, cookieHeader);
      return new NextResponse(null, { status: 204 });
    }

    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  } catch (err) {
    return errorJson(err);
  }
}
