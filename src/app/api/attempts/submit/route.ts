import { NextResponse } from "next/server";
import {
  getAttemptById,
  getLatestRunningAttempt,
  createAttempt,
  updateAttempt,
  getUserById,
  getUserByEmail,
} from "@/lib/db";
import { MODULE_CATALOG } from "@/lib/constants";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    let moduleId = body.module_id ?? body.moduleId;
    let moduleName = body.module_name ?? body.moduleName;

    // Resolve module ID if missing or provided by name
    if (!moduleId && moduleName) {
      const foundMod = MODULE_CATALOG.find(
        (m) =>
          m.name.toLowerCase().includes(String(moduleName).toLowerCase()) ||
          String(moduleName).toLowerCase().includes(m.name.toLowerCase()),
      );
      if (foundMod) {
        moduleId = foundMod.id;
        moduleName = foundMod.name;
      }
    }

    if (!moduleId) {
      moduleId = 1;
    }

    if (!moduleName) {
      const foundMod = MODULE_CATALOG.find((m) => m.id === Number(moduleId));
      moduleName = foundMod ? foundMod.name : `Module ${moduleId}`;
    }

    // Validate and resolve user_id and email strictly from DB
    const rawUserId = body.user_id ?? body.userId;
    const rawUserEmail = body.user_email ?? body.userEmail ?? body.email;

    if (rawUserId === undefined && !rawUserEmail) {
      return NextResponse.json(
        { error: "User ID or user email is required to submit an attempt" },
        { status: 400 },
      );
    }

    let matchedUser = null;

    // 1. If user_id provided, look up by numeric ID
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

    // 2. If user email provided, look up or verify match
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

    const finalUserId = matchedUser.id;
    const userEmail = matchedUser.email;

    const calculatedScore =
      typeof body.score === "number"
        ? body.score
        : typeof body.summary?.score === "number"
          ? body.summary.score
          : typeof body.totalMarks === "number"
            ? body.totalMarks
            : typeof body.percentage === "number"
              ? body.percentage
              : 85;

    const resultStatus =
      body.assessment_result ||
      body.result ||
      body.summary?.result ||
      (calculatedScore >= 60 ? "PASS" : "FAIL");

    const rawStatus = (body.attempt_status || body.status || "").trim();
    const isExplicitRunning =
      rawStatus.toLowerCase() === "running" ||
      rawStatus.toLowerCase() === "attempting" ||
      rawStatus.toLowerCase() === "in_progress";

    const finalStatus = isExplicitRunning
      ? "Running"
      : rawStatus
        ? (rawStatus.toLowerCase() === "ended"
            ? "Ended"
            : rawStatus.toLowerCase() === "completed"
              ? "Completed"
              : rawStatus.toLowerCase() === "failed"
                ? "Failed"
                : rawStatus)
        : (body.assessmentStatus === "COMPLETED"
            ? "Completed"
            : body.assessmentStatus === "FAILED"
              ? "Failed"
              : "Ended");

    const completedAt = isExplicitRunning
      ? null
      : (body.completed_at || body.completedAt || body.ended_at || new Date().toISOString());

    // Check if an explicit attempt_id or latest running attempt should be updated
    const explicitAttemptId =
      body.attempt_id ?? body.attemptId ?? (typeof body.id === "number" ? body.id : undefined);

    let targetRunningAttempt = null;
    if (explicitAttemptId) {
      targetRunningAttempt = await getAttemptById(Number(explicitAttemptId));
    }

    if (!targetRunningAttempt) {
      targetRunningAttempt = await getLatestRunningAttempt(
        finalUserId,
        Number(moduleId),
      );
    }

    if (targetRunningAttempt) {
      // Update the existing running attempt to Ended
      const updated = await updateAttempt(targetRunningAttempt.id, {
        ...body,
        user_id: finalUserId,
        user_email: userEmail,
        module_id: Number(moduleId),
        module_name: moduleName,
        attempt_status: finalStatus,
        assessment_result: resultStatus,
        result: resultStatus,
        score: calculatedScore,
        totalMarks: typeof body.totalMarks === "number" ? body.totalMarks : calculatedScore,
        maxMarks: typeof body.maxMarks === "number" ? body.maxMarks : 100,
        percentage: typeof body.percentage === "number" ? body.percentage : calculatedScore,
        passed: body.passed ?? (resultStatus === "PASS"),
        summary: body.summary,
        performance: body.performance,
        telemetry: body.telemetry,
        scores_breakdown: body.scores_breakdown,
        marksBreakdown: body.marksBreakdown,
        performances: body.performances,
        mistakes: Array.isArray(body.mistakes) ? body.mistakes : [],
        started_at: targetRunningAttempt.started_at || body.started_at || body.timestamp || new Date().toISOString(),
        completed_at: completedAt,
      });

      return NextResponse.json(
        {
          message: `Attempt #${targetRunningAttempt.id} successfully ended and submitted`,
          attempt: updated,
          ...updated,
        },
        { status: 200 },
      );
    }

    // Otherwise create a new attempt marked as Ended
    const newAttempt = await createAttempt({
      ...body,
      user_id: finalUserId,
      user_email: userEmail,
      module_id: Number(moduleId),
      module_name: moduleName,
      attempt_status: finalStatus,
      assessment_result: resultStatus,
      result: resultStatus,
      score: calculatedScore,
      totalMarks: typeof body.totalMarks === "number" ? body.totalMarks : calculatedScore,
      maxMarks: typeof body.maxMarks === "number" ? body.maxMarks : 100,
      percentage: typeof body.percentage === "number" ? body.percentage : calculatedScore,
      passed: body.passed ?? (resultStatus === "PASS"),
      summary: body.summary,
      performance: body.performance,
      telemetry: body.telemetry,
      scores_breakdown: body.scores_breakdown,
      marksBreakdown: body.marksBreakdown,
      performances: body.performances,
      mistakes: Array.isArray(body.mistakes) ? body.mistakes : [],
      started_at: body.started_at || body.timestamp || new Date().toISOString(),
      completed_at: completedAt,
    });

    return NextResponse.json(
      {
        message: "Attempt submitted successfully",
        attempt: newAttempt,
        ...newAttempt,
      },
      { status: 201 },
    );
  } catch (error: any) {
    console.error("Error submitting attempt:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
