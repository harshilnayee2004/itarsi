import { NextResponse } from "next/server";
import {
  logAttemptEvent,
  parseJsonBodySafe,
  parsePositiveIntId,
  resolveOptionalUserFromBody,
} from "@/lib/attemptLifecycle";
import {
  getAttemptById,
  getLatestRunningAttempt,
  recordAttemptHeartbeat,
} from "@/lib/db";

export const dynamic = "force-dynamic";

const ROUTE = "attempts/heartbeat";

export async function POST(request: Request) {
  try {
    const { body, errorResponse } = await parseJsonBodySafe(request, ROUTE);
    if (errorResponse || !body) return errorResponse!;

    const rawAttemptId = body.attempt_id ?? body.attemptId ?? body.id;
    const hasAttemptIdInput =
      rawAttemptId !== undefined &&
      rawAttemptId !== null &&
      String(rawAttemptId).trim() !== "";

    let explicitAttemptId: number | null = null;
    if (hasAttemptIdInput) {
      explicitAttemptId = parsePositiveIntId(rawAttemptId);
      if (explicitAttemptId === null) {
        const msg = `Invalid attempt ID provided: "${rawAttemptId}"`;
        logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
        return NextResponse.json({ error: msg }, { status: 400 });
      }
    }

    const userResolution = await resolveOptionalUserFromBody(body, ROUTE);
    if (userResolution.errorResponse) return userResolution.errorResponse;
    const matchedUser = userResolution.user;

    let targetAttempt = null;
    if (explicitAttemptId !== null) {
      targetAttempt = await getAttemptById(explicitAttemptId);
      if (!targetAttempt) {
        const msg = `Attempt #${explicitAttemptId} not found`;
        logAttemptEvent(ROUTE, {
          httpStatus: 404,
          attemptId: explicitAttemptId,
          error: msg,
        });
        return NextResponse.json({ error: msg }, { status: 404 });
      }

      if (matchedUser && targetAttempt.user_id !== matchedUser.id) {
        const msg = `Attempt #${explicitAttemptId} belongs to another user`;
        logAttemptEvent(ROUTE, {
          httpStatus: 403,
          attemptId: targetAttempt.id,
          oldStatus: targetAttempt.attempt_status,
          newStatus: targetAttempt.attempt_status,
          error: msg,
        });
        return NextResponse.json({ error: msg }, { status: 403 });
      }
    } else {
      if (!matchedUser) {
        const msg =
          "Provide attempt_id, user_id, or user_email to send a heartbeat";
        logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      const rawModuleId = body.module_id ?? body.moduleId;
      const parsedMod =
        rawModuleId !== undefined && rawModuleId !== null && rawModuleId !== ""
          ? parsePositiveIntId(rawModuleId)
          : null;
      targetAttempt = await getLatestRunningAttempt(
        matchedUser.id,
        parsedMod ?? undefined,
      );

      if (!targetAttempt) {
        const msg = "No running attempt found for heartbeat";
        logAttemptEvent(ROUTE, { httpStatus: 404, error: msg });
        return NextResponse.json({ error: msg }, { status: 404 });
      }
    }

    const oldStatus = targetAttempt.attempt_status || "Unknown";
    const { updated, attempt } = await recordAttemptHeartbeat(targetAttempt.id);

    if (!attempt) {
      const msg = `Attempt #${targetAttempt.id} not found`;
      logAttemptEvent(ROUTE, {
        httpStatus: 404,
        attemptId: targetAttempt.id,
        oldStatus,
        error: msg,
      });
      return NextResponse.json({ error: msg }, { status: 404 });
    }

    if (!updated) {
      const msg = `Attempt #${attempt.id} has already ended (${attempt.attempt_status})`;
      logAttemptEvent(ROUTE, {
        httpStatus: 409,
        attemptId: attempt.id,
        oldStatus,
        newStatus: attempt.attempt_status,
        endReason: attempt.end_reason,
        action: "heartbeat_rejected_ended",
        error: msg,
      });
      return NextResponse.json(
        {
          success: false,
          ended: true,
          attempt_id: attempt.id,
          attempt_status: attempt.attempt_status,
          end_reason: attempt.end_reason ?? null,
          last_seen_at: attempt.last_seen_at ?? null,
          message: msg,
        },
        { status: 409 },
      );
    }

    logAttemptEvent(ROUTE, {
      httpStatus: 200,
      attemptId: attempt.id,
      oldStatus,
      newStatus: attempt.attempt_status,
      action: "heartbeat",
    });

    return NextResponse.json(
      {
        success: true,
        attempt_id: attempt.id,
        attempt_status: attempt.attempt_status,
        last_seen_at: attempt.last_seen_at ?? null,
      },
      { status: 200 },
    );
  } catch (error: any) {
    const msg = error?.message || "Internal Server Error";
    logAttemptEvent(ROUTE, { httpStatus: 500, error: msg });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
