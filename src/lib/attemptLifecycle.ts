import { NextResponse } from "next/server";
import { MODULE_CATALOG, normalizeSubmoduleId } from "@/lib/constants";
import {
  createAttempt,
  endStaleHeartbeatAttempts,
  getAttemptById,
  getLatestRunningAttempt,
  getUserByEmail,
  getUserById,
  recordObjectVisit,
  updateAttempt,
} from "@/lib/db";
import {
  isRunningAttemptStatusValue,
  maskEmailForLog,
  toUtcIsoString,
} from "@/lib/db/utils";
import { extractVisitedObjectsFromPayload } from "@/lib/objectVisitIngest";
import type { Attempt, AttemptEndReason, User } from "@/types";

export function logAttemptEvent(
  route: string,
  details: {
    httpStatus: number;
    attemptId?: number | null;
    oldStatus?: string | null;
    newStatus?: string | null;
    endReason?: string | null;
    action?: string;
    error?: string | null;
  },
) {
  const parts = [
    `[${route}]`,
    `http=${details.httpStatus}`,
    `attemptId=${details.attemptId ?? "null"}`,
    `oldStatus=${details.oldStatus ?? "null"}`,
    `newStatus=${details.newStatus ?? "null"}`,
  ];
  if (details.endReason) parts.push(`endReason=${details.endReason}`);
  if (details.action) parts.push(`action=${details.action}`);
  if (details.error) parts.push(`error=${JSON.stringify(details.error)}`);

  const line = parts.join(" ");
  if (details.httpStatus >= 500) {
    console.error(line);
  } else if (details.httpStatus >= 400) {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export async function parseJsonBodySafe(
  request: Request,
  route: string,
): Promise<{ body?: Record<string, any>; errorResponse?: NextResponse }> {
  let rawText = "";
  try {
    rawText = await request.text();
  } catch (err: any) {
    const msg = err?.message || "Failed to read request body";
    logAttemptEvent(route, { httpStatus: 400, error: msg });
    return {
      errorResponse: NextResponse.json({ error: msg }, { status: 400 }),
    };
  }

  if (!rawText || !rawText.trim()) {
    const msg = "Request body is empty; valid JSON object is required";
    logAttemptEvent(route, { httpStatus: 400, error: msg });
    return {
      errorResponse: NextResponse.json({ error: msg }, { status: 400 }),
    };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      const msg = "Request body must be a JSON object";
      logAttemptEvent(route, { httpStatus: 400, error: msg });
      return {
        errorResponse: NextResponse.json({ error: msg }, { status: 400 }),
      };
    }
    return { body: parsed as Record<string, any> };
  } catch {
    const msg = "Invalid JSON in request body";
    logAttemptEvent(route, { httpStatus: 400, error: msg });
    return {
      errorResponse: NextResponse.json({ error: msg }, { status: 400 }),
    };
  }
}

export function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
    }
  }
  return null;
}

export async function resolveOptionalUserFromBody(
  body: Record<string, any>,
  route: string,
): Promise<{
  user: User | null;
  hasUserInput: boolean;
  errorResponse?: NextResponse;
}> {
  const rawUserId = body.user_id ?? body.userId;
  const rawUserEmail = body.user_email ?? body.userEmail ?? body.email;

  const hasUserId =
    rawUserId !== undefined &&
    rawUserId !== null &&
    String(rawUserId).trim() !== "";
  const hasUserEmail =
    typeof rawUserEmail === "string" && rawUserEmail.trim().length > 0;

  if (!hasUserId && !hasUserEmail) {
    return { user: null, hasUserInput: false };
  }

  let matchedUser: User | null = null;

  if (hasUserId) {
    let parsedUserId: number | null = parsePositiveIntId(rawUserId);
    if (parsedUserId === null && typeof rawUserId === "string") {
      const digitsOnly = rawUserId.replace(/\D/g, "");
      if (digitsOnly) {
        parsedUserId = parsePositiveIntId(digitsOnly);
      }
    }

    if (parsedUserId === null) {
      const msg = `Invalid user ID provided: "${rawUserId}"`;
      logAttemptEvent(route, { httpStatus: 400, error: msg });
      return {
        user: null,
        hasUserInput: true,
        errorResponse: NextResponse.json({ error: msg }, { status: 400 }),
      };
    }

    matchedUser = await getUserById(parsedUserId);
    if (!matchedUser) {
      const msg = `User with ID ${parsedUserId} not found in database`;
      logAttemptEvent(route, { httpStatus: 404, error: msg });
      return {
        user: null,
        hasUserInput: true,
        errorResponse: NextResponse.json({ error: msg }, { status: 404 }),
      };
    }
  }

  if (hasUserEmail) {
    const cleanEmail = String(rawUserEmail).trim().toLowerCase();
    const userByEmail = await getUserByEmail(cleanEmail);
    const masked = maskEmailForLog(cleanEmail);

    if (!userByEmail) {
      const msg = "User with provided email not found in database";
      logAttemptEvent(route, {
        httpStatus: 404,
        error: `${msg} (${masked})`,
      });
      return {
        user: null,
        hasUserInput: true,
        errorResponse: NextResponse.json({ error: msg }, { status: 404 }),
      };
    }

    if (matchedUser && matchedUser.id !== userByEmail.id) {
      const msg = `User ID (${matchedUser.id}) and provided email refer to different users`;
      logAttemptEvent(route, {
        httpStatus: 400,
        error: `${msg} (${masked})`,
      });
      return {
        user: null,
        hasUserInput: true,
        errorResponse: NextResponse.json({ error: msg }, { status: 400 }),
      };
    }

    matchedUser = userByEmail;
  }

  return { user: matchedUser, hasUserInput: true };
}

function resolveModuleFromBody(body: Record<string, any>): {
  moduleId?: number;
  moduleName?: string;
} {
  const rawModuleId = body.module_id ?? body.moduleId;
  const rawModuleName = body.module_name ?? body.moduleName;

  let moduleId: number | undefined;
  let moduleName: string | undefined =
    typeof rawModuleName === "string" && rawModuleName.trim()
      ? rawModuleName.trim()
      : undefined;

  if (
    rawModuleId !== undefined &&
    rawModuleId !== null &&
    String(rawModuleId).trim() !== ""
  ) {
    const parsed = Number(rawModuleId);
    if (Number.isInteger(parsed) && parsed > 0) {
      moduleId = parsed;
    }
  }

  if (!moduleId && moduleName) {
    const foundMod = MODULE_CATALOG.find(
      (m) =>
        m.name.toLowerCase().includes(moduleName!.toLowerCase()) ||
        moduleName!.toLowerCase().includes(m.name.toLowerCase()),
    );
    if (foundMod) {
      moduleId = foundMod.id;
      moduleName = foundMod.name;
    }
  }

  if (moduleId && !moduleName) {
    const foundMod = MODULE_CATALOG.find((m) => m.id === moduleId);
    moduleName = foundMod ? foundMod.name : `Module ${moduleId}`;
  }

  return { moduleId, moduleName };
}

function extractExplicitScore(body: Record<string, any>): number | undefined {
  const candidates = [
    body.score,
    body.summary?.score,
    body.totalMarks,
    body.percentage,
  ];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isFinite(val)) {
      return val;
    }
  }
  return undefined;
}

function extractExplicitResult(body: Record<string, any>): string | undefined {
  const raw =
    body.assessment_result ?? body.result ?? body.summary?.result ?? "";
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;
  const upper = trimmed.toUpperCase();
  if (
    upper === "IN PROGRESS" ||
    upper === "IN_PROGRESS" ||
    upper === "YET TO ATTEMPT"
  ) {
    return undefined;
  }
  return trimmed;
}

function normalizeEndedStatus(body: Record<string, any>): string {
  const rawStatus = String(body.attempt_status || body.status || "").trim();
  const lower = rawStatus.toLowerCase();
  if (!rawStatus) {
    if (body.assessmentStatus === "COMPLETED") return "Completed";
    if (body.assessmentStatus === "FAILED") return "Failed";
    return "Ended";
  }
  if (lower === "end" || lower === "ended") return "Ended";
  if (lower === "completed") return "Completed";
  if (lower === "failed") return "Failed";
  if (isRunningAttemptStatusValue(lower)) return "Ended";
  return rawStatus;
}

async function ingestSubmitVisitedObjects(
  body: Record<string, any>,
  attempt: Attempt,
): Promise<Attempt> {
  if (
    !Array.isArray(body.visited_objects) &&
    !Array.isArray(body.object_visits)
  ) {
    return attempt;
  }
  const sourcePayload = Array.isArray(body.visited_objects)
    ? body
    : { ...body, visited_objects: body.object_visits };
  const items = extractVisitedObjectsFromPayload(sourcePayload);
  if (items.length === 0) return attempt;

  try {
    for (const item of items) {
      const subId = item.submodule_id
        ? normalizeSubmoduleId(item.submodule_id, attempt.module_id)
        : null;
      await recordObjectVisit({
        attempt_id: attempt.id,
        user_id: attempt.user_id,
        module_id: attempt.module_id,
        submodule_id: subId,
        object_id: item.object_id,
        object_name: item.object_name,
        visited_at: item.visited_at,
      });
    }
    return (await getAttemptById(attempt.id)) ?? attempt;
  } catch (err) {
    console.warn("Non-fatal: failed to ingest visited_objects on submit:", err);
    return attempt;
  }
}

export function isAttemptCurrentlyRunning(attempt: Attempt): boolean {
  if (isRunningAttemptStatusValue(attempt.attempt_status)) return true;
  const resultLower = (attempt.result || attempt.assessment_result || "")
    .trim()
    .toLowerCase();
  return (
    !attempt.completed_at &&
    (resultLower === "in progress" ||
      resultLower === "in_progress" ||
      resultLower === "yet to attempt")
  );
}

export async function handleAttemptSubmission(
  request: Request,
  options: { route: string; allowStartRunning?: boolean },
): Promise<NextResponse> {
  const { route, allowStartRunning = false } = options;

  try {
    const { body, errorResponse } = await parseJsonBodySafe(request, route);
    if (errorResponse || !body) return errorResponse!;

    // Sweep any stale heartbeat attempts first so state is up-to-date
    await endStaleHeartbeatAttempts();

    // 1. Check optional explicit attempt_id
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
        logAttemptEvent(route, { httpStatus: 400, error: msg });
        return NextResponse.json({ error: msg }, { status: 400 });
      }
    }

    // 2. Resolve optional user (only required if attempt_id is not provided)
    const userResolution = await resolveOptionalUserFromBody(body, route);
    if (userResolution.errorResponse) return userResolution.errorResponse;
    const matchedUser = userResolution.user;

    // 3. Locate target attempt
    let targetAttempt: Attempt | null = null;
    const { moduleId: bodyModuleId, moduleName: bodyModuleName } =
      resolveModuleFromBody(body);

    if (explicitAttemptId !== null) {
      targetAttempt = await getAttemptById(explicitAttemptId);
      if (!targetAttempt) {
        const msg = `Attempt #${explicitAttemptId} not found`;
        logAttemptEvent(route, {
          httpStatus: 404,
          attemptId: explicitAttemptId,
          error: msg,
        });
        return NextResponse.json({ error: msg }, { status: 404 });
      }

      if (matchedUser && targetAttempt.user_id !== matchedUser.id) {
        const msg = `Attempt #${explicitAttemptId} belongs to another user`;
        logAttemptEvent(route, {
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
          "Provide attempt_id, user_id, or user_email to submit an attempt";
        logAttemptEvent(route, { httpStatus: 400, error: msg });
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      targetAttempt = await getLatestRunningAttempt(
        matchedUser.id,
        bodyModuleId,
      );
    }

    // 4. Support legacy POST /api/attempts with explicit Running status when creating
    const rawStatusStr = String(body.attempt_status || body.status || "").trim();
    const isExplicitRunning = isRunningAttemptStatusValue(rawStatusStr);

    if (allowStartRunning && isExplicitRunning && !targetAttempt && matchedUser) {
      const activeRunning = await getLatestRunningAttempt(matchedUser.id);
      if (activeRunning) {
        const msg =
          "A simulation attempt is already in progress for this user. Please complete or submit the active attempt before starting a new one.";
        logAttemptEvent(route, {
          httpStatus: 409,
          attemptId: activeRunning.id,
          oldStatus: activeRunning.attempt_status,
          newStatus: activeRunning.attempt_status,
          error: msg,
        });
        return NextResponse.json(
          {
            error: msg,
            running: true,
            running_attempt: activeRunning,
            attempt_id: activeRunning.id,
            attempt_status: activeRunning.attempt_status,
            module_id: activeRunning.module_id,
            module_name: activeRunning.module_name,
            started_at: activeRunning.started_at,
          },
          { status: 409 },
        );
      }

      const startedAt =
        toUtcIsoString(body.started_at || body.timestamp) ||
        new Date().toISOString();

      const newRunning = await createAttempt({
        ...body,
        user_id: matchedUser.id,
        user_email: matchedUser.email,
        module_id: bodyModuleId ?? 1,
        module_name: bodyModuleName ?? MODULE_CATALOG[0]?.name ?? "Module 1",
        attempt_status: "Running",
        assessment_result: "IN PROGRESS",
        result: "IN PROGRESS",
        score: 0,
        totalMarks: 0,
        maxMarks: typeof body.maxMarks === "number" ? body.maxMarks : 100,
        percentage: 0,
        passed: false,
        mistakes: Array.isArray(body.mistakes) ? body.mistakes : [],
        started_at: startedAt,
        completed_at: null,
      });

      logAttemptEvent(route, {
        httpStatus: 201,
        attemptId: newRunning.id,
        oldStatus: null,
        newStatus: newRunning.attempt_status,
        action: "created_running",
      });

      return NextResponse.json(newRunning, { status: 201 });
    }

    // 5. Compute score, result, status, and endReason (no 85/PASS default!)
    const explicitScore = extractExplicitScore(body);
    const explicitResult = extractExplicitResult(body);
    const hasScore = explicitScore !== undefined;
    const hasResult = explicitResult !== undefined;

    const finalScore = hasScore ? explicitScore! : 0;
    const finalResult = hasResult
      ? explicitResult!
      : hasScore
        ? finalScore >= 60
          ? "PASS"
          : "FAIL"
        : "FAIL";

    const finalStatus =
      !hasScore && !hasResult ? "Ended" : normalizeEndedStatus(body);
    const endReason: AttemptEndReason =
      !hasScore && !hasResult ? "interrupted" : "submitted";

    const completedAt =
      toUtcIsoString(body.completed_at || body.completedAt || body.ended_at) ||
      new Date().toISOString();

    // 6. Existing attempt found: enforce idempotency and late-score rules
    if (targetAttempt) {
      const oldStatus = targetAttempt.attempt_status || "Unknown";
      const runningNow = isAttemptCurrentlyRunning(targetAttempt);

      if (!runningNow) {
        const existingEndReason = (targetAttempt.end_reason || "")
          .trim()
          .toLowerCase();

        // Already submitted (or legacy ended with null end_reason): never overwrite
        if (existingEndReason === "submitted" || existingEndReason === "") {
          logAttemptEvent(route, {
            httpStatus: 200,
            attemptId: targetAttempt.id,
            oldStatus,
            newStatus: oldStatus,
            endReason: existingEndReason || "submitted",
            action: "ignored_already_submitted",
          });
          return NextResponse.json(
            {
              message: `Attempt #${targetAttempt.id} has already ended and was not overwritten`,
              duplicate: true,
              attempt: targetAttempt,
              ...targetAttempt,
            },
            { status: 200 },
          );
        }

        // Ended by timeout or interrupted: only overwrite if a real submission with a score arrives
        if (!hasScore) {
          logAttemptEvent(route, {
            httpStatus: 200,
            attemptId: targetAttempt.id,
            oldStatus,
            newStatus: oldStatus,
            endReason: existingEndReason,
            action: "ignored_duplicate_end",
          });
          return NextResponse.json(
            {
              message: `Attempt #${targetAttempt.id} already ended (${existingEndReason}) and was not overwritten`,
              duplicate: true,
              attempt: targetAttempt,
              ...targetAttempt,
            },
            { status: 200 },
          );
        }
      }

      const resolvedModuleId = bodyModuleId ?? targetAttempt.module_id;
      const resolvedModuleName = bodyModuleName ?? targetAttempt.module_name;

      const updated = await updateAttempt(targetAttempt.id, {
        ...body,
        user_id: targetAttempt.user_id,
        user_email: targetAttempt.user_email,
        module_id: resolvedModuleId,
        module_name: resolvedModuleName,
        attempt_status: finalStatus,
        assessment_result: finalResult,
        result: finalResult,
        score: finalScore,
        totalMarks:
          typeof body.totalMarks === "number" ? body.totalMarks : finalScore,
        maxMarks:
          typeof body.maxMarks === "number"
            ? body.maxMarks
            : (targetAttempt.maxMarks ?? 100),
        percentage:
          typeof body.percentage === "number" ? body.percentage : finalScore,
        passed: body.passed ?? finalResult.toUpperCase() === "PASS",
        summary:
          body.summary ??
          ({
            ...(targetAttempt.summary || {}),
            result: finalResult,
            score: finalScore,
            is_passed: finalResult.toUpperCase() === "PASS",
          }),
        performance: body.performance ?? targetAttempt.performance,
        telemetry: body.telemetry ?? targetAttempt.telemetry,
        scores_breakdown:
          body.scores_breakdown ?? targetAttempt.scores_breakdown,
        marksBreakdown: body.marksBreakdown ?? targetAttempt.marksBreakdown,
        performances: body.performances ?? targetAttempt.performances,
        mistakes: Array.isArray(body.mistakes)
          ? body.mistakes
          : (targetAttempt.mistakes ?? []),
        started_at:
          targetAttempt.started_at ||
          toUtcIsoString(body.started_at || body.timestamp) ||
          new Date().toISOString(),
        completed_at: completedAt,
        end_reason: endReason,
      });

      const finalUpdated = updated
        ? await ingestSubmitVisitedObjects(body, updated)
        : updated;

      const actionName = !runningNow ? "late_score_accepted" : "ended_attempt";
      logAttemptEvent(route, {
        httpStatus: 200,
        attemptId: targetAttempt.id,
        oldStatus,
        newStatus: finalUpdated?.attempt_status ?? finalStatus,
        endReason,
        action: actionName,
      });

      return NextResponse.json(
        {
          message: `Attempt #${targetAttempt.id} successfully ended and submitted`,
          late_submission: !runningNow,
          attempt: finalUpdated,
          ...finalUpdated,
        },
        { status: 200 },
      );
    }

    // 7. No running attempt found: do NOT create a new attempt if no score/result
    if (!hasScore && !hasResult) {
      const msg = "No running attempt found to end";
      logAttemptEvent(route, {
        httpStatus: 404,
        attemptId: null,
        oldStatus: null,
        newStatus: null,
        error: msg,
      });
      return NextResponse.json({ error: msg }, { status: 404 });
    }

    const fallbackModId = bodyModuleId ?? 1;
    const fallbackModName =
      bodyModuleName ??
      MODULE_CATALOG.find((m) => m.id === fallbackModId)?.name ??
      `Module ${fallbackModId}`;

    const newAttempt = await createAttempt({
      ...body,
      user_id: matchedUser!.id,
      user_email: matchedUser!.email,
      module_id: fallbackModId,
      module_name: fallbackModName,
      attempt_status: finalStatus,
      assessment_result: finalResult,
      result: finalResult,
      score: finalScore,
      totalMarks:
        typeof body.totalMarks === "number" ? body.totalMarks : finalScore,
      maxMarks: typeof body.maxMarks === "number" ? body.maxMarks : 100,
      percentage:
        typeof body.percentage === "number" ? body.percentage : finalScore,
      passed: body.passed ?? finalResult.toUpperCase() === "PASS",
      summary:
        body.summary ??
        ({
          result: finalResult,
          score: finalScore,
          is_passed: finalResult.toUpperCase() === "PASS",
        }),
      mistakes: Array.isArray(body.mistakes) ? body.mistakes : [],
      started_at:
        toUtcIsoString(body.started_at || body.timestamp) ||
        new Date().toISOString(),
      completed_at: completedAt,
      end_reason: "submitted",
    });

    const finalNewAttempt = await ingestSubmitVisitedObjects(body, newAttempt);

    logAttemptEvent(route, {
      httpStatus: 201,
      attemptId: finalNewAttempt.id,
      oldStatus: null,
      newStatus: finalNewAttempt.attempt_status,
      endReason: "submitted",
      action: "created_submitted",
    });

    return NextResponse.json(
      {
        message: "Attempt submitted successfully",
        attempt: finalNewAttempt,
        ...finalNewAttempt,
      },
      { status: 201 },
    );
  } catch (error: any) {
    const msg = error?.message || "Internal Server Error";
    logAttemptEvent(route, {
      httpStatus: 500,
      error: msg,
    });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
