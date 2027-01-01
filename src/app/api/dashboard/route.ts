import { NextResponse } from "next/server";
import { parsePositiveIntId } from "@/lib/attemptLifecycle";
import { requireAuthenticatedUser } from "@/lib/authSession";
import { getAttemptsPaginated, getDashboardStats } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user: authUser, errorResponse } =
      await requireAuthenticatedUser(request);
    if (errorResponse) return errorResponse;
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const rawUserId = searchParams.get("user_id");
    const rawTz = searchParams.get("tz_offset");
    const rawLimit = searchParams.get("recent_limit");
    const includeTelemetry = searchParams.get("include_telemetry") === "true";

    let targetUserId: number | undefined;
    if (rawUserId !== null && rawUserId.trim() !== "") {
      const parsedUser = parsePositiveIntId(rawUserId);
      if (!parsedUser) {
        return NextResponse.json(
          { error: "user_id must be a positive integer" },
          { status: 400 },
        );
      }
      if (authUser.role !== "admin" && parsedUser !== authUser.id) {
        return NextResponse.json(
          { error: "Forbidden: cannot view another user's dashboard" },
          { status: 403 },
        );
      }
      targetUserId = parsedUser;
    } else if (authUser.role !== "admin") {
      targetUserId = authUser.id;
    }

    const tzOffsetMinutes =
      rawTz !== null && rawTz.trim() !== "" && !Number.isNaN(Number(rawTz))
        ? Number(rawTz)
        : 0;

    const parsedLimit =
      rawLimit !== null && rawLimit.trim() !== ""
        ? parsePositiveIntId(rawLimit)
        : null;
    const recentLimit = parsedLimit
      ? Math.min(50, parsedLimit)
      : targetUserId
        ? 10
        : 5;

    const [stats, recentPage] = await Promise.all([
      getDashboardStats({
        userId: targetUserId,
        tzOffsetMinutes,
      }),
      getAttemptsPaginated({
        page: 1,
        limit: recentLimit,
        userId: targetUserId,
        slim: !includeTelemetry,
        includeTelemetry,
      }),
    ]);

    return NextResponse.json({
      stats,
      recent_attempts: recentPage.items,
      pagination: recentPage.pagination,
    });
  } catch (error) {
    console.error("Error fetching dashboard data:", error);
    const message =
      error instanceof Error ? error.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
