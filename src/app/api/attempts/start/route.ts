import { NextResponse } from "next/server";
import {
  createAttempt,
  getUserById,
  getUserByEmail,
  getLatestRunningAttempt,
  updateUser,
} from "@/lib/db";
import { MODULE_CATALOG } from "@/lib/constants";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawUserId = searchParams.get("user_id") || searchParams.get("userId");
    const rawUserEmail =
      searchParams.get("email") ||
      searchParams.get("user_email") ||
      searchParams.get("userEmail");
    const rawModuleId =
      searchParams.get("module_id") || searchParams.get("moduleId");

    let matchedUser = null;

    if (rawUserId) {
      const parsedUserId = parseInt(rawUserId.replace(/\D/g, "") || rawUserId, 10);
      if (!isNaN(parsedUserId) && parsedUserId > 0) {
        matchedUser = await getUserById(parsedUserId);
      }
    }

    if (!matchedUser && rawUserEmail) {
      matchedUser = await getUserByEmail(rawUserEmail.trim().toLowerCase());
    }

    if (!matchedUser) {
      return NextResponse.json(
        { error: "Provide a valid user_id or user email query parameter" },
        { status: 400 },
      );
    }

    const moduleId = rawModuleId ? parseInt(rawModuleId, 10) : undefined;
    const runningAttempt = await getLatestRunningAttempt(
      matchedUser.id,
      isNaN(moduleId as number) ? undefined : moduleId,
    );

    if (!runningAttempt) {
      return NextResponse.json(
        {
          running: false,
          message: "No running attempt found for user",
          attempt: null,
        },
        { status: 200 },
      );
    }

    return NextResponse.json(
      {
        running: true,
        attempt: runningAttempt,
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Error fetching running attempt:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // 1. Resolve User
    const rawUserId = body.user_id ?? body.userId;
    const rawUserEmail = body.user_email ?? body.userEmail ?? body.email;

    if (rawUserId === undefined && !rawUserEmail) {
      return NextResponse.json(
        { error: "User ID or user email is required to start an attempt" },
        { status: 400 },
      );
    }

    let matchedUser = null;

    if (rawUserId !== undefined && rawUserId !== null && rawUserId !== "") {
      let parsedUserId: number = NaN;
      if (typeof rawUserId === "number") {
        parsedUserId = rawUserId;
      } else if (typeof rawUserId === "string") {
        const digitsOnly = rawUserId.replace(/\D/g, "");
        parsedUserId = digitsOnly ? parseInt(digitsOnly, 10) : parseInt(rawUserId, 10);
      }

      if (isNaN(parsedUserId) || parsedUserId <= 0) {
        return NextResponse.json(
          { error: `Invalid user ID provided: "${rawUserId}"` },
          { status: 400 },
        );
      }

      matchedUser = await getUserById(parsedUserId);
      if (!matchedUser) {
        return NextResponse.json(
          { error: `User with ID ${rawUserId} not found in database` },
          { status: 404 },
        );
      }
    }

    if (rawUserEmail && typeof rawUserEmail === "string" && rawUserEmail.trim().length > 0) {
      const cleanEmail = rawUserEmail.trim().toLowerCase();
      const userByEmail = await getUserByEmail(cleanEmail);

      if (!userByEmail) {
        return NextResponse.json(
          { error: `User with email '${rawUserEmail}' not found in database` },
          { status: 404 },
        );
      }

      if (matchedUser && matchedUser.id !== userByEmail.id) {
        return NextResponse.json(
          {
            error: `User ID (${matchedUser.id}) and email ('${rawUserEmail}') refer to different users`,
          },
          { status: 400 },
        );
      }

      matchedUser = userByEmail;
    }

    if (!matchedUser) {
      return NextResponse.json(
        { error: "User could not be found with the provided credentials" },
        { status: 404 },
      );
    }

    // 2. Resolve Module
    const rawModuleId = body.module_id ?? body.moduleId;
    const rawModuleName = body.module_name ?? body.moduleName;

    if (
      (rawModuleId === undefined || rawModuleId === null || rawModuleId === "") &&
      !rawModuleName
    ) {
      return NextResponse.json(
        { error: "Module ID or module name is required to start an attempt" },
        { status: 400 },
      );
    }

    let resolvedModuleId: number | null = null;
    let resolvedModuleName: string | null = null;

    if (rawModuleId !== undefined && rawModuleId !== null && rawModuleId !== "") {
      const parsed =
        typeof rawModuleId === "number"
          ? rawModuleId
          : parseInt(
              String(rawModuleId).replace(/\D/g, "") || String(rawModuleId),
              10,
            );
      if (isNaN(parsed) || parsed <= 0) {
        return NextResponse.json(
          { error: `Invalid module ID provided: "${rawModuleId}"` },
          { status: 400 },
        );
      }

      const foundMod = MODULE_CATALOG.find((m) => m.id === parsed);
      if (!foundMod) {
        return NextResponse.json(
          { error: `Module with ID ${parsed} not found in catalog` },
          { status: 404 },
        );
      }
      resolvedModuleId = foundMod.id;
      resolvedModuleName = foundMod.name;
    } else if (rawModuleName) {
      const trimmedName = String(rawModuleName).trim();
      const foundMod = MODULE_CATALOG.find(
        (m) =>
          m.name.toLowerCase() === trimmedName.toLowerCase() ||
          m.key.toLowerCase() === trimmedName.toLowerCase() ||
          m.name.toLowerCase().includes(trimmedName.toLowerCase()) ||
          trimmedName.toLowerCase().includes(m.name.toLowerCase()) ||
          m.submodules.some(
            (s) =>
              s.name.toLowerCase() === trimmedName.toLowerCase() ||
              s.key.toLowerCase() === trimmedName.toLowerCase(),
          ),
      );
      if (!foundMod) {
        return NextResponse.json(
          { error: `Module with name "${rawModuleName}" not found in catalog` },
          { status: 404 },
        );
      }
      resolvedModuleId = foundMod.id;
      resolvedModuleName = foundMod.name;
    }

    if (!resolvedModuleId || !resolvedModuleName) {
      return NextResponse.json(
        { error: "Module ID or module name is required to start an attempt" },
        { status: 400 },
      );
    }

    // 3. Verify no existing attempt is currently running for this user
    const existingRunningAttempt = await getLatestRunningAttempt(matchedUser.id);
    if (existingRunningAttempt) {
      return NextResponse.json(
        {
          error: "A simulation attempt is already in progress for this user. Please complete or submit the active attempt before starting a new one.",
          running: true,
          running_attempt: existingRunningAttempt,
          attempt_id: existingRunningAttempt.id,
          attempt_status: existingRunningAttempt.attempt_status,
          module_id: existingRunningAttempt.module_id,
          module_name: existingRunningAttempt.module_name,
          started_at: existingRunningAttempt.started_at,
        },
        { status: 409 },
      );
    }

    // 4. Create new running attempt
    const rawStatus = (body.attempt_status || body.status || "Running").trim();
    const finalStatus =
      rawStatus.toLowerCase() === "running" ||
      rawStatus.toLowerCase() === "attempting" ||
      rawStatus.toLowerCase() === "in_progress"
        ? "Running"
        : rawStatus;

    const startedAt =
      body.started_at ||
      body.timestamp ||
      new Date().toISOString();

    const newAttempt = await createAttempt({
      user_id: matchedUser.id,
      user_email: matchedUser.email,
      module_id: resolvedModuleId,
      module_name: resolvedModuleName,
      session_id: body.session_id ?? body.sessionId ?? undefined,
      attempt_status: finalStatus,
      assessment_result: "IN PROGRESS",
      result: "IN PROGRESS",
      score: 0,
      totalMarks: 0,
      maxMarks: 100,
      percentage: 0,
      passed: false,
      assessmentStatus: "IN_PROGRESS",
      summary: {
        result: "IN PROGRESS",
        score: 0,
        is_passed: false,
        critical_failure: false,
        critical_failure_reason: "",
        safe_stop_detected: false,
        collision_detected: false,
      },
      performance: body.performance || undefined,
      telemetry: body.telemetry || undefined,
      scores_breakdown: body.scores_breakdown || undefined,
      marksBreakdown: body.marksBreakdown || undefined,
      performances: body.performances || undefined,
      mistakes: Array.isArray(body.mistakes) ? body.mistakes : [],
      signal_records: body.signal_records || undefined,
      started_at: startedAt,
      completed_at: null,
      raw_data: body,
    });

    // Update user's last_login timestamp upon starting an attempt
    await updateUser(matchedUser.id, { last_login: startedAt }).catch(() => {});

    return NextResponse.json(
      {
        message: "Attempt started successfully",
        attempt: newAttempt,
        attempt_id: newAttempt.id,
        id: newAttempt.id,
        status: newAttempt.attempt_status,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Error starting attempt:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
