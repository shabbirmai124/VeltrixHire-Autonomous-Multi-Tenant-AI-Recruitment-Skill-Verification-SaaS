import { NextResponse, type NextRequest } from "next/server";
import {
  handleAddNote,
  handleAnalyticsOverview,
  handleApplyToJob,
  handleBillingStatus,
  handleBillingUpgradeRequest,
  handleCreateJob,
  handleDemoJob,
  handleDemoWorkspace,
  handleExportCsv,
  handleGetAssessment,
  handleGetPublicJob,
  handleGetTeamSettings,
  handleHealth,
  handleInviteTeamMember,
  handleJobLeaderboard,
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
  handleUpdateTeamSettings,
  mapErrorToResponse,
} from "@/lib/server/handlers";
import type { ApplicationStage } from "@/lib/types";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

function errorJson(err: unknown) {
  const { status, detail } = mapErrorToResponse(err);
  return NextResponse.json({ detail }, { status });
}

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const { path } = await context.params;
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
      const filename = `veltrixhire-${p1.slice(0, 8)}-candidates.csv`;
      return new NextResponse(csvText, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      });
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

    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  } catch (err) {
    return errorJson(err);
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { path } = await context.params;
    const authHeader = req.headers.get("authorization");
    const cookieHeader = req.headers.get("cookie");
    const [p0, p1, p2] = path;

    if (path.length === 3 && p0 === "jobs" && p1 && p2 === "apply") {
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
      return NextResponse.json(
        await handlePolishJob(
          authHeader,
          body as Parameters<typeof handlePolishJob>[1],
          cookieHeader
        )
      );
    }
    if (path.length === 1 && p0 === "jobs") {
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
      return NextResponse.json(
        await handleSemanticSearch(
          authHeader,
          p1,
          body as Parameters<typeof handleSemanticSearch>[2],
          cookieHeader
        )
      );
    }
    if (path.length === 3 && p0 === "applications" && p1 && p2 === "notes") {
      return NextResponse.json(
        await handleAddNote(
          authHeader,
          p1,
          String(body.note ?? ""),
          cookieHeader
        ),
        { status: 201 }
      );
    }
    if (path.length === 3 && p0 === "assessments" && p1 && p2 === "start") {
      return NextResponse.json(await handleStartAssessment(p1));
    }
    if (
      path.length === 3 &&
      p0 === "assessments" &&
      p1 &&
      p2 === "telemetry"
    ) {
      return NextResponse.json(
        await handleTelemetry(
          p1,
          body as Parameters<typeof handleTelemetry>[1]
        )
      );
    }
    if (path.length === 3 && p0 === "assessments" && p1 && p2 === "run-code") {
      return NextResponse.json(
        await handleRunCode(p1, body as Parameters<typeof handleRunCode>[1])
      );
    }
    if (path.length === 3 && p0 === "assessments" && p1 && p2 === "submit") {
      return NextResponse.json(
        await handleSubmitAssessment(
          p1,
          body as Parameters<typeof handleSubmitAssessment>[1]
        )
      );
    }
    if (path.length === 2 && p0 === "billing" && p1 === "upgrade-request") {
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

    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  } catch (err) {
    return errorJson(err);
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const { path } = await context.params;
    const authHeader = req.headers.get("authorization");
    const cookieHeader = req.headers.get("cookie");
    const [p0, p1, p2] = path;

    if (path.length === 3 && p0 === "team" && p1 === "members" && p2) {
      await handleRemoveTeamMember(authHeader, p2, cookieHeader);
      return new NextResponse(null, { status: 204 });
    }

    return NextResponse.json({ detail: "Not found." }, { status: 404 });
  } catch (err) {
    return errorJson(err);
  }
}
