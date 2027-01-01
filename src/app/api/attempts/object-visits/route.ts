import { NextResponse } from "next/server";
import {
  isAttemptCurrentlyRunning,
  logAttemptEvent,
  parseJsonBodySafe,
  parsePositiveIntId,
  resolveOptionalUserFromBody,
} from "@/lib/attemptLifecycle";
import { requireAuthenticatedUser } from "@/lib/authSession";
import {
  normalizeSubmoduleId,
  resolveCanonicalSubmodule,
  resolveModuleFromCatalog,
} from "@/lib/constants";
import {
  endStaleHeartbeatAttempts,
  getAttemptById,
  getLatestRunningAttempt,
  getObjectVisitsByAttempt,
  recordObjectVisit,
} from "@/lib/db";
import { extractVisitedObjectsFromPayload } from "@/lib/objectVisitIngest";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ROUTE = "GET /api/attempts/object-visits";
  try {
    const { user: authUser, errorResponse } =
      await requireAuthenticatedUser(request);
    if (errorResponse || !authUser) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const attemptIdParam = searchParams.get("attempt_id");
    const moduleIdParam = searchParams.get("module_id");
    const submoduleParam =
      searchParams.get("submodule_id") ?? searchParams.get("sub_module");

    if (!attemptIdParam) {
      const msg = "attempt_id query parameter is required";
      logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const attemptId = parsePositiveIntId(attemptIdParam);
    if (!attemptId) {
      const msg = "attempt_id must be a positive integer";
      logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const attempt = await getAttemptById(attemptId);
    if (!attempt) {
      const msg = `Attempt with ID ${attemptId} not found`;
      logAttemptEvent(ROUTE, {
        httpStatus: 404,
        attemptId,
        error: msg,
      });
      return NextResponse.json({ error: msg }, { status: 404 });
    }

    if (authUser.role !== "admin" && attempt.user_id !== authUser.id) {
      const msg =
        "Forbidden: you can only access your own attempt object visits";
      logAttemptEvent(ROUTE, {
        httpStatus: 403,
        attemptId,
        error: msg,
      });
      return NextResponse.json({ error: msg }, { status: 403 });
    }

    let resolvedModuleId: number | undefined;
    if (moduleIdParam !== null && moduleIdParam.trim() !== "") {
      const parsedMod = parsePositiveIntId(moduleIdParam);
      if (!parsedMod) {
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

    let resolvedSubmoduleId: string | undefined;
    if (submoduleParam !== null && submoduleParam.trim() !== "") {
      const canonical = resolveCanonicalSubmodule(
        submoduleParam,
        resolvedModuleId,
      );
      if (resolvedModuleId === undefined && canonical) {
        resolvedModuleId = canonical.module_id;
      }
      resolvedSubmoduleId =
        normalizeSubmoduleId(submoduleParam, resolvedModuleId) ??
        submoduleParam.trim();
    }

    const summary = await getObjectVisitsByAttempt(
      attemptId,
      resolvedModuleId,
      resolvedSubmoduleId,
    );

    return NextResponse.json(summary);
  } catch (err: any) {
    const msg = err?.message || "Failed to retrieve object visits";
    logAttemptEvent(ROUTE, { httpStatus: 500, error: msg });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const ROUTE = "POST /api/attempts/object-visits";
  try {
    const { user: authUser, errorResponse } =
      await requireAuthenticatedUser(request);
    if (errorResponse || !authUser) return errorResponse!;

    await endStaleHeartbeatAttempts();

    const { body, errorResponse: parseErr } = await parseJsonBodySafe(
      request,
      ROUTE,
    );
    if (parseErr || !body) return parseErr!;

    const extractedVisits = extractVisitedObjectsFromPayload(body);

    if (extractedVisits.length === 0) {
      const msg = "object_id is required and must be a non-empty string";
      logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const firstVisit = extractedVisits[0];
    const rawModuleId = body.module_id ?? body.moduleId;
    const rawModuleName = body.module_name ?? body.moduleName;
    const rawSubmodule =
      body.submodule_id ??
      body.submoduleId ??
      body.sub_module_id ??
      body.sub_module ??
      body.subModule ??
      firstVisit.submodule_id;

    let resolvedModule = null;
    if (
      rawModuleId !== undefined &&
      rawModuleId !== null &&
      rawModuleId !== ""
    ) {
      const parsedModId = parsePositiveIntId(rawModuleId);
      if (!parsedModId) {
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
    } else if (
      rawModuleName !== undefined &&
      rawModuleName !== null &&
      String(rawModuleName).trim() !== ""
    ) {
      resolvedModule = resolveModuleFromCatalog(null, String(rawModuleName));
      if (!resolvedModule) {
        const msg = `Module "${rawModuleName}" not found in catalog`;
        logAttemptEvent(ROUTE, { httpStatus: 404, error: msg });
        return NextResponse.json({ error: msg }, { status: 404 });
      }
    } else if (typeof rawSubmodule === "string" && rawSubmodule.trim() !== "") {
      const canonical = resolveCanonicalSubmodule(rawSubmodule);
      if (canonical) {
        resolvedModule = resolveModuleFromCatalog(canonical.module_id);
      }
    }

    if (!resolvedModule) {
      const msg = "module_id or module_name is required";
      logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const resolvedSubmoduleId =
      typeof rawSubmodule === "string" && rawSubmodule.trim() !== ""
        ? normalizeSubmoduleId(rawSubmodule, resolvedModule.id)
        : null;

    const rawAttemptId = body.attempt_id ?? body.attemptId;
    let explicitAttemptId: number | null = null;
    if (
      rawAttemptId !== undefined &&
      rawAttemptId !== null &&
      rawAttemptId !== ""
    ) {
      explicitAttemptId = parsePositiveIntId(rawAttemptId);
      if (!explicitAttemptId) {
        const msg = "attempt_id must be a positive integer";
        logAttemptEvent(ROUTE, { httpStatus: 400, error: msg });
        return NextResponse.json({ error: msg }, { status: 400 });
      }
    }

    const optionalUser = await resolveOptionalUserFromBody(body, ROUTE);
    if (optionalUser.errorResponse) {
      return optionalUser.errorResponse;
    }

    if (
      authUser.role !== "admin" &&
      optionalUser.user &&
      optionalUser.user.id !== authUser.id
    ) {
      const msg = "Forbidden: cannot record object visits for another user";
      logAttemptEvent(ROUTE, {
        httpStatus: 403,
        attemptId: explicitAttemptId,
        error: msg,
      });
      return NextResponse.json({ error: msg }, { status: 403 });
    }

    let targetAttempt = null;
    if (explicitAttemptId !== null) {
      targetAttempt = await getAttemptById(explicitAttemptId);
      if (!targetAttempt) {
        const msg = `Attempt with ID ${explicitAttemptId} not found`;
        logAttemptEvent(ROUTE, {
          httpStatus: 404,
          attemptId: explicitAttemptId,
          error: msg,
        });
        return NextResponse.json({ error: msg }, { status: 404 });
      }
      if (authUser.role !== "admin" && targetAttempt.user_id !== authUser.id) {
        const msg = `Forbidden: Attempt ${targetAttempt.id} does not belong to the authenticated user`;
        logAttemptEvent(ROUTE, {
          httpStatus: 403,
          attemptId: targetAttempt.id,
          oldStatus: targetAttempt.attempt_status,
          error: msg,
        });
        return NextResponse.json({ error: msg }, { status: 403 });
      }
      if (optionalUser.user && targetAttempt.user_id !== optionalUser.user.id) {
        const msg = `Attempt ${targetAttempt.id} does not belong to user ${optionalUser.user.id}`;
        logAttemptEvent(ROUTE, {
          httpStatus: 403,
          attemptId: targetAttempt.id,
          oldStatus: targetAttempt.attempt_status,
          error: msg,
        });
        return NextResponse.json({ error: msg }, { status: 403 });
      }
    } else {
      const targetUserId = optionalUser.user?.id ?? authUser.id;
      targetAttempt = await getLatestRunningAttempt(targetUserId);
      if (!targetAttempt) {
        const msg = `No active running attempt found for user ${targetUserId}`;
        logAttemptEvent(ROUTE, { httpStatus: 404, error: msg });
        return NextResponse.json({ error: msg }, { status: 404 });
      }
    }

    if (!isAttemptCurrentlyRunning(targetAttempt)) {
      const msg = `Cannot record object visit: attempt ${targetAttempt.id} is already "${targetAttempt.attempt_status}"`;
      logAttemptEvent(ROUTE, {
        httpStatus: 409,
        attemptId: targetAttempt.id,
        oldStatus: targetAttempt.attempt_status,
        error: msg,
      });
      return NextResponse.json({ error: msg }, { status: 409 });
    }

    let lastResult: Awaited<ReturnType<typeof recordObjectVisit>> | null = null;
    let anyInserted = false;
    let insertedCount = 0;

    for (const item of extractedVisits) {
      const itemSubmoduleId = item.submodule_id
        ? normalizeSubmoduleId(item.submodule_id, resolvedModule.id)
        : resolvedSubmoduleId;
      const itemRes = await recordObjectVisit({
        attempt_id: targetAttempt.id,
        user_id: targetAttempt.user_id,
        module_id: resolvedModule.id,
        submodule_id: itemSubmoduleId,
        object_id: item.object_id,
        object_name: item.object_name,
        visited_at: item.visited_at,
      });
      if (itemRes.inserted) {
        anyInserted = true;
        insertedCount += 1;
      }
      lastResult = itemRes;
    }

    const result = lastResult!;
    const httpStatus = anyInserted ? 201 : 200;
    logAttemptEvent(ROUTE, {
      httpStatus,
      attemptId: targetAttempt.id,
      oldStatus: targetAttempt.attempt_status,
      newStatus: targetAttempt.attempt_status,
    });

    return NextResponse.json(
      {
        success: true,
        duplicate: !anyInserted,
        inserted_count: insertedCount,
        visit: result.visit,
        attempt_id: result.summary.attempt_id,
        module_id: result.summary.module_id,
        module_name: result.summary.module_name,
        submodule_id:
          result.visit.submodule_id ?? result.summary.submodule_id ?? null,
        object_name: result.visit.object_name ?? null,
        equipment_name: result.visit.equipment_name ?? null,
        visited_count: result.summary.visited_count,
        total_objects: result.summary.total_objects,
        visited_object_ids: result.summary.visited_object_ids,
        visited_objects: result.summary.visited_objects,
      },
      { status: httpStatus },
    );
  } catch (err: any) {
    const msg = err?.message || "Failed to record object visit";
    logAttemptEvent(ROUTE, { httpStatus: 500, error: msg });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
