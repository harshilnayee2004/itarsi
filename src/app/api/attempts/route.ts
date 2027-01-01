import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  getAllAttempts,
  getAttemptsPaginated,
  getDashboardStats,
  getUserById,
  getUserByEmail,
  dropAllAttempts,
  verifyPassword,
} from "@/lib/db";
import { parsePositiveIntId } from "@/lib/attemptLifecycle";
import { handleAttemptSubmission } from "@/lib/attemptLifecycle";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");
    const userIdParam = searchParams.get("user_id");
    const moduleIdParam = searchParams.get("module_id");
    const slim = searchParams.get("slim") === "1" || searchParams.get("slim") === "true";
    const includeStats =
      searchParams.get("include_stats") === "1" ||
      searchParams.get("include_stats") === "true";
    const tzParam = searchParams.get("tz_offset");
    const includeTelemetryParam = searchParams.get("include_telemetry");

    let userId: number | undefined;
    if (userIdParam !== null && userIdParam.trim() !== "") {
      const parsed = parsePositiveIntId(userIdParam);
      if (!parsed) {
        return NextResponse.json(
          { error: "user_id must be a positive integer" },
          { status: 400 },
        );
      }
      userId = parsed;
    }

    let moduleId: number | undefined;
    if (moduleIdParam !== null && moduleIdParam.trim() !== "") {
      const parsed = parsePositiveIntId(moduleIdParam);
      if (!parsed) {
        return NextResponse.json(
          { error: "module_id must be a positive integer" },
          { status: 400 },
        );
      }
      moduleId = parsed;
    }

    const isPaginatedRequest =
      pageParam !== null ||
      limitParam !== null ||
      userId !== undefined ||
      moduleId !== undefined ||
      slim ||
      includeStats;

    if (isPaginatedRequest) {
      const page = pageParam ? Math.max(1, Number(pageParam) || 1) : 1;
      const limit = limitParam
        ? Math.min(200, Math.max(1, Number(limitParam) || 20))
        : 20;
      const includeTelemetry =
        includeTelemetryParam !== null
          ? includeTelemetryParam === "true" || includeTelemetryParam === "1"
          : !slim;
      const tzOffsetMinutes =
        tzParam !== null && tzParam.trim() !== "" && !Number.isNaN(Number(tzParam))
          ? Number(tzParam)
          : 0;

      const [result, stats] = await Promise.all([
        getAttemptsPaginated({
          page,
          limit,
          userId,
          moduleId,
          slim,
          includeTelemetry,
        }),
        includeStats
          ? getDashboardStats({ userId, tzOffsetMinutes })
          : Promise.resolve(undefined),
      ]);

      return NextResponse.json({
        items: result.items,
        pagination: result.pagination,
        ...(stats ? { stats } : {}),
      });
    }

    const attempts = await getAllAttempts();
    return NextResponse.json(attempts);
  } catch (error: any) {
    console.error("Error fetching attempts:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  return handleAttemptSubmission(request, {
    route: "attempts",
    allowStartRunning: true,
  });
}

export async function DELETE(request: Request) {
  try {
    if (process.env.NODE_ENV !== "development") {
      return NextResponse.json(
        {
          error:
            "Dropping all attempts is only allowed in development mode (NODE_ENV=development).",
        },
        { status: 403 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const { password, email } = body;

    if (!password || typeof password !== "string") {
      return NextResponse.json(
        { error: "Admin password is required to drop all attempts." },
        { status: 400 },
      );
    }

    // Authenticate the current admin user
    let adminUser = null;

    // 1. Check active session cookie
    try {
      const cookieStore = await cookies();
      const sessionCookie = cookieStore.get("auth_session")?.value;
      if (sessionCookie) {
        const decoded = Buffer.from(sessionCookie, "base64").toString("utf-8");
        const sessionData = JSON.parse(decoded);
        if (sessionData?.id) {
          adminUser = await getUserById(sessionData.id);
        }
      }
    } catch {}

    // 2. If no cookie session user resolved or if explicit email passed, verify that admin
    if (!adminUser && email && typeof email === "string") {
      adminUser = await getUserByEmail(email.trim().toLowerCase());
    }

    // 3. Fallback: if session didn't match directly, try finding the admin by email
    if (!adminUser && typeof email === "string" && email.trim()) {
      adminUser = await getUserByEmail(email.trim().toLowerCase());
    }

    if (!adminUser) {
      return NextResponse.json(
        {
          error:
            "No authenticated administrator session found. Please log in as an administrator.",
        },
        { status: 401 },
      );
    }

    if (adminUser.role !== "admin") {
      return NextResponse.json(
        { error: "Unauthorized. Administrator privileges are required." },
        { status: 403 },
      );
    }

    const isPasswordValid = verifyPassword(password, adminUser.password);
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "Incorrect admin password. Authorization failed." },
        { status: 401 },
      );
    }

    await dropAllAttempts();

    return NextResponse.json({
      success: true,
      message: "All attempt records have been successfully dropped.",
    });
  } catch (error: any) {
    console.error("Error dropping all attempts:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

