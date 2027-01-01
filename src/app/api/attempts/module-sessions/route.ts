import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/authSession";
import { parseJsonBodySafe, parsePositiveIntId } from "@/lib/attemptLifecycle";
import {
  MAIN_MODULE_NAMES,
  normalizeSubmoduleId,
  resolveCanonicalSubmodule,
  resolveModuleFromCatalog,
} from "@/lib/constants";
import {
  getAttemptById,
  getModuleSessionEntries,
  getUserById,
  upsertModuleSessionEntry,
} from "@/lib/db";
import { toUtcIsoString } from "@/lib/db/utils";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ROUTE = "POST /api/attempts/module-sessions";
  try {
    const { user: authUser, errorResponse } =
      await requireAuthenticatedUser(request);
    if (errorResponse || !authUser) return errorResponse!;

    const { body, errorResponse: parseErr } = await parseJsonBodySafe(
      request,
      ROUTE,
    );
    if (parseErr || !body) return parseErr!;

    const entryId =
      typeof body.entry_id === "string" ? body.entry_id.trim() : "";
    if (!entryId) {
      return NextResponse.json(
        { error: "entry_id is required and must be a non-empty string" },
        { status: 400 },
      );
    }

    const userId = parsePositiveIntId(body.user_id ?? body.userId);
    if (!userId) {
      return NextResponse.json(
        { error: "user_id is required and must be a positive integer" },
        { status: 400 },
      );
    }

    const attemptId = parsePositiveIntId(body.attempt_id ?? body.attemptId);
    if (!attemptId) {
      return NextResponse.json(
        { error: "attempt_id is required and must be a positive integer" },
        { status: 400 },
      );
    }

    if (authUser.role !== "admin" && authUser.id !== userId) {
      return NextResponse.json(
        { error: "Forbidden: cannot write module sessions for another user" },
        { status: 403 },
      );
    }

    const rawSubModule =
      typeof body.sub_module === "string"
        ? body.sub_module.trim()
        : typeof body.submodule_id === "string"
          ? body.submodule_id.trim()
          : "";
    if (!rawSubModule) {
      return NextResponse.json(
        { error: "sub_module is required and must be a non-empty string" },
        { status: 400 },
      );
    }

    const rawMainModule =
      typeof body.main_module === "string" ? body.main_module.trim() : "";

    let moduleId: number | null = null;
    if (body.module_id !== undefined && body.module_id !== null) {
      moduleId = parsePositiveIntId(body.module_id);
      if (!moduleId || !resolveModuleFromCatalog(moduleId)) {
        return NextResponse.json(
          { error: `Invalid module_id: ${body.module_id}` },
          { status: 400 },
        );
      }
    } else {
      const canonicalSub = resolveCanonicalSubmodule(rawSubModule);
      if (canonicalSub) {
        moduleId = canonicalSub.module_id;
      } else if (rawMainModule) {
        const modInfo = resolveModuleFromCatalog(null, rawMainModule);
        if (modInfo) moduleId = modInfo.id;
      }
    }

    const canonicalSub = resolveCanonicalSubmodule(rawSubModule, moduleId);
    const mainModule =
      rawMainModule ||
      canonicalSub?.main_module ||
      (moduleId ? MAIN_MODULE_NAMES[moduleId] : "") ||
      "";
    if (!mainModule) {
      return NextResponse.json(
        { error: "main_module is required and must be a non-empty string" },
        { status: 400 },
      );
    }

    const normalizedSubModule =
      normalizeSubmoduleId(rawSubModule, moduleId) ?? rawSubModule;

    const rawSeq = body.entry_sequence;
    const entrySequence =
      typeof rawSeq === "number"
        ? rawSeq
        : typeof rawSeq === "string" && /^\d+$/.test(rawSeq.trim())
          ? Number(rawSeq.trim())
          : NaN;
    if (!Number.isInteger(entrySequence) || entrySequence < 0) {
      return NextResponse.json(
        { error: "entry_sequence must be a non-negative integer" },
        { status: 400 },
      );
    }

    const entryTimestampUtc = toUtcIsoString(body.entry_timestamp_utc);
    if (!entryTimestampUtc) {
      return NextResponse.json(
        { error: "entry_timestamp_utc must be a valid ISO-8601 UTC timestamp" },
        { status: 400 },
      );
    }

    let exitTimestampUtc: string | null = null;
    if (
      body.exit_timestamp_utc !== undefined &&
      body.exit_timestamp_utc !== null &&
      String(body.exit_timestamp_utc).trim() !== ""
    ) {
      exitTimestampUtc = toUtcIsoString(body.exit_timestamp_utc);
      if (!exitTimestampUtc) {
        return NextResponse.json(
          { error: "exit_timestamp_utc must be a valid ISO-8601 UTC timestamp" },
          { status: 400 },
        );
      }
    }

    let durationSeconds: number | null = null;
    if (
      body.duration_seconds !== undefined &&
      body.duration_seconds !== null &&
      body.duration_seconds !== ""
    ) {
      const numDur = Number(body.duration_seconds);
      if (!Number.isFinite(numDur) || numDur < 0) {
        return NextResponse.json(
          { error: "duration_seconds must be a non-negative number" },
          { status: 400 },
        );
      }
      durationSeconds = numDur;
    }

    const targetUser = await getUserById(userId);
    if (!targetUser) {
      return NextResponse.json(
        { error: `User with ID ${userId} not found` },
        { status: 404 },
      );
    }

    const attempt = await getAttemptById(attemptId);
    if (!attempt) {
      return NextResponse.json(
        { error: `Attempt with ID ${attemptId} not found` },
        { status: 404 },
      );
    }

    if (attempt.user_id !== userId) {
      return NextResponse.json(
        {
          error: `Attempt ${attemptId} belongs to user ${attempt.user_id}, not user ${userId}`,
        },
        { status: 403 },
      );
    }

    const isOpen =
      typeof body.is_open === "boolean"
        ? body.is_open
        : exitTimestampUtc === null;

    const closedReason =
      typeof body.closed_reason === "string" && body.closed_reason.trim() !== ""
        ? body.closed_reason.trim()
        : null;

    const result = await upsertModuleSessionEntry({
      entry_id: entryId,
      user_id: userId,
      attempt_id: attemptId,
      module_id: moduleId,
      main_module: mainModule,
      sub_module: normalizedSubModule,
      entry_sequence: entrySequence,
      entry_timestamp_utc: entryTimestampUtc,
      exit_timestamp_utc: exitTimestampUtc,
      duration_seconds: durationSeconds,
      is_open: isOpen,
      closed_reason: closedReason,
    });

    if (result.conflict) {
      return NextResponse.json(
        {
          error:
            result.conflict_reason ||
            `entry_id "${entryId}" already belongs to a different attempt_id or user_id`,
          existing_entry: {
            entry_id: result.entry.entry_id,
            attempt_id: result.entry.attempt_id,
            user_id: result.entry.user_id,
          },
        },
        { status: 409 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        created: result.created,
        entry: result.entry,
      },
      { status: result.created ? 201 : 200 },
    );
  } catch (error) {
    console.error("POST /api/attempts/module-sessions error:", error);
    return NextResponse.json(
      { error: "Failed to record module session entry" },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  try {
    const { user: authUser, errorResponse } =
      await requireAuthenticatedUser(request);
    if (errorResponse || !authUser) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const userIdParam = searchParams.get("user_id");
    const attemptIdParam = searchParams.get("attempt_id");
    const moduleIdParam = searchParams.get("module_id");
    const subModuleParam =
      searchParams.get("sub_module") ?? searchParams.get("submodule_id");

    let userId: number | undefined;
    if (userIdParam !== null && userIdParam.trim() !== "") {
      const parsedUser = parsePositiveIntId(userIdParam);
      if (!parsedUser) {
        return NextResponse.json(
          { error: "user_id must be a positive integer" },
          { status: 400 },
        );
      }
      if (authUser.role !== "admin" && parsedUser !== authUser.id) {
        return NextResponse.json(
          { error: "Forbidden: cannot read module sessions for another user" },
          { status: 403 },
        );
      }
      userId = parsedUser;
    } else if (authUser.role !== "admin") {
      userId = authUser.id;
    }

    let attemptId: number | undefined;
    let attemptOwnerId: number | null = null;
    if (attemptIdParam !== null && attemptIdParam.trim() !== "") {
      const parsedAttempt = parsePositiveIntId(attemptIdParam);
      if (!parsedAttempt) {
        return NextResponse.json(
          { error: "attempt_id must be a positive integer" },
          { status: 400 },
        );
      }
      const attempt = await getAttemptById(parsedAttempt);
      if (!attempt) {
        return NextResponse.json(
          { error: `Attempt with ID ${parsedAttempt} not found` },
          { status: 404 },
        );
      }
      if (authUser.role !== "admin" && attempt.user_id !== authUser.id) {
        return NextResponse.json(
          { error: "Forbidden: cannot read module sessions for another user's attempt" },
          { status: 403 },
        );
      }
      attemptId = parsedAttempt;
      attemptOwnerId = attempt.user_id;
    }

    let moduleId: number | undefined;
    if (moduleIdParam !== null && moduleIdParam.trim() !== "") {
      const parsedMod = parsePositiveIntId(moduleIdParam);
      if (!parsedMod) {
        return NextResponse.json(
          { error: "module_id must be a positive integer" },
          { status: 400 },
        );
      }
      moduleId = parsedMod;
    }

    let subModule: string | undefined;
    if (subModuleParam !== null && subModuleParam.trim() !== "") {
      const canonical = resolveCanonicalSubmodule(subModuleParam, moduleId);
      if (moduleId === undefined && canonical) {
        moduleId = canonical.module_id;
      }
      subModule =
        normalizeSubmoduleId(subModuleParam, moduleId) ?? subModuleParam.trim();
    }

    const result = await getModuleSessionEntries({
      user_id: userId,
      attempt_id: attemptId,
      module_id: moduleId,
      sub_module: subModule,
    });

    return NextResponse.json({
      attempt_id: attemptId ?? null,
      user_id: userId ?? attemptOwnerId ?? null,
      modules: result.modules,
      entries: result.entries,
    });
  } catch (error) {
    console.error("GET /api/attempts/module-sessions error:", error);
    return NextResponse.json(
      { error: "Failed to fetch module sessions" },
      { status: 500 },
    );
  }
}
