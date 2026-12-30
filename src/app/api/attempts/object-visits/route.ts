import { NextResponse } from "next/server";
import {
  isAttemptCurrentlyRunning,
  logAttemptEvent,
  parseJsonBodySafe,
  parsePositiveIntId,
  resolveOptionalUserFromBody,
} from "@/lib/attemptLifecycle";
import { resolveModuleFromCatalog } from "@/lib/constants";
import {
  endStaleHeartbeatAttempts,
  getAttemptById,
  getLatestRunningAttempt,
  getObjectVisitsByAttempt,
  recordObjectVisit,
} from "@/lib/db";

export const dynamic = "force-dynamic";

const ROUTE = "attempts/object-visits";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawAttemptId =
      searchParams.get("attempt_id") ?? searchParams.get("attemptId");

    if (!rawAttemptId || !rawAttemptId.trim()) {
      const msg = "attempt_id query parameter is required";
      logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const attemptId = parsePositiveIntId(rawAttemptId);
    if (attemptId === null) {
      const msg = "attempt_id must be a positive integer";
      logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const attempt = await getAttemptById(attemptId);
    if (!attempt) {
      const msg = `Attempt #${attemptId} not found`;
      logAttemptEvent(ROUTE, {
        httpStatus: 404,
        attemptId,
        error: msg,
      });
      return NextResponse.json({ error: msg }, { status: 404 });
    }

    const rawModuleId =
      searchParams.get("module_id") ?? searchParams.get("moduleId");
    let resolvedModuleId: number | undefined;

    if (rawModuleId !== null && rawModuleId.trim() !== "") {
      const parsedMod = parsePositiveIntId(rawModuleId);
      if (parsedMod === null) {
        const msg = "module_id must be a positive integer";
        logAttemptEvent(ROUTE, { httpStatus: 400, attemptId, error: msg });
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      const modInfo = resolveModuleFromCatalog(parsedMod);
      if (!modInfo) {
        const msg = `Module with ID ${parsedMod} not found in catalog`;
        logAttemptEvent(ROUTE, { httpStatus: 404, attemptId, error: msg });
        return NextResponse.json({ error: msg }, { status: 404 });
      }
      resolvedModuleId = modInfo.id;
    }

    const summary = await getObjectVisitsByAttempt(attemptId, resolvedModuleId);

    return NextResponse.json(
      {
        ...summary,
        attempt_status: attempt.attempt_status,
      },
      { status: 200 },
    );
  } catch (error: any) {
    const msg = error?.message || "Internal Server Error";
    logAttemptEvent(ROUTE, { httpStatus: 500, error: msg });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { body, errorResponse } = await parseJsonBodySafe(request, ROUTE);
    if (errorResponse || !body) return errorResponse!;

    await endStaleHeartbeatAttempts();

    // 1. Validate object_id
    const rawObjectId = body.object_id ?? body.objectId;
    const cleanObjectId =
      typeof rawObjectId === "string"
        ? rawObjectId.trim()
        : typeof rawObjectId === "number" && Number.isFinite(rawObjectId)
          ? String(rawObjectId)
          : "";

    if (!cleanObjectId || cleanObjectId.length > 255) {
      const msg =
        "object_id is required and must be a non-empty string (max 255 chars)";
      logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    // 2. Validate module_id / module_name
    const rawModuleId = body.module_id ?? body.moduleId;
    const rawModuleName =
      body.module_name ?? body.moduleName ?? body.module_key ?? body.moduleKey;

    const hasModuleId =
      rawModuleId !== undefined &&
      rawModuleId !== null &&
      String(rawModuleId).trim() !== "";
    const hasModuleName =
      typeof rawModuleName === "string" && rawModuleName.trim().length > 0;

    if (!hasModuleId && !hasModuleName) {
      const msg = "module_id or module_name is required";
      logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    let resolvedModule = null;
    if (hasModuleId) {
      const parsedModId = parsePositiveIntId(rawModuleId);
      if (parsedModId === null) {
        const msg = "module_id must be a positive integer";
        logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      resolvedModule = resolveModuleFromCatalog(parsedModId);
      if (!resolvedModule) {
        const msg = `Module with ID ${parsedModId} not found in catalog`;
        logAttemptEvent(ROUTE, { httpStatus: 404, error: msg });
        return NextResponse.json({ error: msg }, { status: 404 });
      }
    } else {
      resolvedModule = resolveModuleFromCatalog(null, String(rawModuleName));
      if (!resolvedModule) {
        const msg = `Module "${rawModuleName}" not found in catalog`;
        logAttemptEvent(ROUTE, { httpStatus: 404, error: msg });
        return NextResponse.json({ error: msg }, { status: 404 });
      }
    }

    // 3. Resolve attempt_id and/or user
    const rawAttemptId = body.attempt_id ?? body.attemptId;
    const hasAttemptId =
      rawAttemptId !== undefined &&
      rawAttemptId !== null &&
      String(rawAttemptId).trim() !== "";

    let explicitAttemptId: number | null = null;
    if (hasAttemptId) {
      explicitAttemptId = parsePositiveIntId(rawAttemptId);
      if (explicitAttemptId === null) {
        const msg = `Invalid attempt_id provided: "${rawAttemptId}"`;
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
          "Provide attempt_id, user_id, or user_email to record an object visit";
        logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
        return NextResponse.json({ error: msg }, { status: 400 });
      }

      targetAttempt = await getLatestRunningAttempt(
        matchedUser.id,
        resolvedModule.id,
      );
      if (!targetAttempt) {
        const msg = "No running attempt found for user";
        logAttemptEvent(ROUTE, { httpStatus: 404, error: msg });
        return NextResponse.json({ error: msg }, { status: 404 });
      }
    }

    // 4. Reject visits after attempt has ended
    if (!isAttemptCurrentlyRunning(targetAttempt)) {
      const msg = `Cannot record object visit: attempt #${targetAttempt.id} has already ended (${targetAttempt.attempt_status})`;
      logAttemptEvent(ROUTE, {
        httpStatus: 409,
        attemptId: targetAttempt.id,
        oldStatus: targetAttempt.attempt_status,
        newStatus: targetAttempt.attempt_status,
        endReason: targetAttempt.end_reason,
        error: msg,
      });
      return NextResponse.json(
        {
          error: msg,
          attempt_id: targetAttempt.id,
          attempt_status: targetAttempt.attempt_status,
          end_reason: targetAttempt.end_reason ?? null,
        },
        { status: 409 },
      );
    }

    // 5. Record visit idempotently
    const rawVisitedAt = body.visited_at ?? body.visitedAt;
    const { inserted, visit, summary } = await recordObjectVisit({
      attempt_id: targetAttempt.id,
      user_id: targetAttempt.user_id,
      module_id: resolvedModule.id,
      object_id: cleanObjectId,
      visited_at: typeof rawVisitedAt === "string" ? rawVisitedAt : undefined,
    });

    const httpStatus = inserted ? 201 : 200;
    logAttemptEvent(ROUTE, {
      httpStatus,
      attemptId: targetAttempt.id,
      oldStatus: targetAttempt.attempt_status,
      newStatus: targetAttempt.attempt_status,
      action: inserted
        ? `visit_recorded(mod=${resolvedModule.id},obj=${cleanObjectId})`
        : `visit_duplicate(mod=${resolvedModule.id},obj=${cleanObjectId})`,
    });

    return NextResponse.json(
      {
        success: true,
        duplicate: !inserted,
        visit,
        attempt_id: targetAttempt.id,
        module_id: resolvedModule.id,
        module_name: resolvedModule.name,
        visited_count: summary.visited_count,
        total_objects: summary.total_objects,
        visited_object_ids: summary.visited_object_ids,
      },
      { status: httpStatus },
    );
  } catch (error: any) {
    const msg = error?.message || "Internal Server Error";
    logAttemptEvent(ROUTE, { httpStatus: 500, error: msg });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
