import bcrypt from "bcryptjs";
import {
  User,
  UserModulePermissions,
  Attempt,
  Mistake,
  AttemptSummary,
  ObjectVisit,
  VisitedObjectItem,
  ModuleObjectVisitSummary,
  AttemptObjectVisitsSummary,
  EquipmentCatalogItem,
  EquipmentCatalogSyncLog,
  SubmoduleCatalogTotal,
  ModuleSessionEntry,
  ModuleSessionSummary,
  Question,
  QuestionOptionKey,
  QuestionnaireResult,
  QuestionnaireAnswerRecord,
  UserModuleStats,
} from "@/types";
import {
  CANONICAL_SUBMODULES,
  MODULE_CATALOG,
  MODULE_ID_TO_NAME,
  getDefaultSubmoduleForModule,
  getSubmoduleDisplayName,
  normalizeSubmoduleId,
  resolveCanonicalSubmodule,
  resolveModuleFromCatalog,
} from "../constants";
import {
  RawUserRow,
  RawAttemptRow,
  RawObjectVisitRow,
  RawEquipmentCatalogRow,
  RawEquipmentCatalogSyncLogRow,
  RawModuleSessionEntryRow,
  RawQuestionRow,
  RawQuestionnaireResultRow,
} from "./types";

export function verifyPassword(
  plainPassword: string,
  storedHashOrPlain?: string | null,
): boolean {
  if (!plainPassword || !storedHashOrPlain) return false;
  if (
    storedHashOrPlain.startsWith("$2b$") ||
    storedHashOrPlain.startsWith("$2a$") ||
    storedHashOrPlain.startsWith("$2y$")
  ) {
    try {
      return bcrypt.compareSync(plainPassword, storedHashOrPlain);
    } catch {
      return false;
    }
  }
  return plainPassword === storedHashOrPlain;
}

export function hashPassword(plainPassword: string): string {
  return bcrypt.hashSync(plainPassword, 12);
}

export function toUtcIsoString(
  val?: string | Date | null,
): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val.toISOString();
  }
  const str = String(val).trim();
  if (
    !str ||
    str.toLowerCase() === "null" ||
    str.toLowerCase() === "undefined"
  ) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(str)) {
    const normalized = str.replace(" ", "T") + "Z";
    const parsed = new Date(normalized);
    return isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

export function isRunningAttemptStatusValue(status?: string | null): boolean {
  const normalized = (status || "").trim().toLowerCase();
  return (
    normalized === "running" ||
    normalized === "attempting" ||
    normalized === "in_progress" ||
    normalized === "in progress"
  );
}

export function maskEmailForLog(email?: string | null): string {
  if (!email) return "none";
  const trimmed = String(email).trim();
  if (!trimmed) return "none";
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) {
    return `${trimmed.slice(0, 2)}***`;
  }
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

export function formatToIsoString(
  val: string | Date | null | undefined,
): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val.toISOString();
  }
  const str = String(val).trim();
  if (
    !str ||
    str.toLowerCase() === "null" ||
    str.toLowerCase() === "undefined"
  ) {
    return null;
  }
  if (
    str.includes("T") &&
    (str.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(str))
  ) {
    return str;
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(str)) {
    return str.replace(" ", "T") + "Z";
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? str : d.toISOString();
}

export function resolveUserPermissions(
  source: Partial<User> | Record<string, any>,
  defaultValue = true,
): Record<keyof UserModulePermissions, boolean> {
  const result = {} as Record<keyof UserModulePermissions, boolean>;
  for (const mod of MODULE_CATALOG) {
    const anySubEnabled = mod.submodules.some(
      (sub) =>
        source[sub.permissionField] !== undefined &&
        Boolean(source[sub.permissionField]),
    );
    const hasSubDefined = mod.submodules.some(
      (sub) => source[sub.permissionField] !== undefined,
    );
    const parentVal =
      source[mod.permissionField] !== undefined
        ? Boolean(source[mod.permissionField])
        : hasSubDefined
          ? anySubEnabled
          : defaultValue;

    result[mod.permissionField] = parentVal;

    for (const sub of mod.submodules) {
      result[sub.permissionField] =
        source[sub.permissionField] !== undefined
          ? Boolean(source[sub.permissionField])
          : parentVal;
    }
  }
  return result;
}

export function mapUserRow(row: RawUserRow): User {
  const lastLoginStr = formatToIsoString(row.last_login);
  const perms = resolveUserPermissions(row as Record<string, any>, true);

  return {
    id: Number(row.id),
    email: row.email,
    role: row.role === "admin" ? "admin" : "crew",
    status: Boolean(row.status),
    last_login: lastLoginStr,
    password: row.password || undefined,
    name: row.name || null,
    division: row.division || null,
    designation: row.designation || null,
    ...perms,
  };
}

export function sanitizeUser<T extends { password?: string | null }>(
  user: T,
): Omit<T, "password"> {
  const { password: _pwd, ...safe } = user;
  return safe;
}

export function build7DayBuckets(
  recentRows: Array<{
    module_id: number | string;
    started_at: string | Date;
  }>,
  tzOffsetMinutes = 0,
): {
  labels: string[];
  recent_attempts_7_days: number;
  module_stats: UserModuleStats[];
} {
  const offsetMs = Number.isFinite(tzOffsetMinutes)
    ? tzOffsetMinutes * 60 * 1000
    : 0;
  const nowShifted = new Date(Date.now() - offsetMs);
  const baseYear = nowShifted.getUTCFullYear();
  const baseMonth = nowShifted.getUTCMonth();
  const baseDay = nowShifted.getUTCDate();

  const labels: string[] = [];
  const dayKeys: string[] = [];
  const dayIdxMap = new Map<string, number>();

  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.UTC(baseYear, baseMonth, baseDay - i));
    const monthNames = [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ];
    const label = `${monthNames[d.getUTCMonth()]} ${d.getUTCDate()}`;
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
    dayIdxMap.set(key, labels.length);
    dayKeys.push(key);
    labels.push(label);
  }

  const moduleCountsMap = new Map<number, number[]>();
  const moduleTotalsMap = new Map<number, number>();
  for (const mod of MODULE_CATALOG) {
    moduleCountsMap.set(mod.id, new Array(7).fill(0));
    moduleTotalsMap.set(mod.id, 0);
  }

  let recentTotal = 0;
  for (const row of recentRows) {
    const modId = Number(row.module_id);
    if (!row.started_at) continue;
    const rawMs =
      row.started_at instanceof Date
        ? row.started_at.getTime()
        : Date.parse(String(row.started_at));
    if (Number.isNaN(rawMs)) continue;

    const shifted = new Date(rawMs - offsetMs);
    const key = `${shifted.getUTCFullYear()}-${shifted.getUTCMonth()}-${shifted.getUTCDate()}`;
    const idx = dayIdxMap.get(key);
    if (idx !== undefined) {
      recentTotal += 1;
      if (!moduleCountsMap.has(modId)) {
        moduleCountsMap.set(modId, new Array(7).fill(0));
        moduleTotalsMap.set(modId, 0);
      }
      moduleCountsMap.get(modId)![idx] += 1;
      moduleTotalsMap.set(modId, (moduleTotalsMap.get(modId) || 0) + 1);
    }
  }

  const module_stats: UserModuleStats[] = MODULE_CATALOG.map((mod) => ({
    module_id: mod.id,
    module_name: mod.name,
    total_attempts: moduleTotalsMap.get(mod.id) || 0,
    daily_attempt_counts: moduleCountsMap.get(mod.id) || new Array(7).fill(0),
  }));

  void dayKeys;
  return {
    labels,
    recent_attempts_7_days: recentTotal,
    module_stats,
  };
}

export function mapAttemptRow(
  row: RawAttemptRow,
  options?: { slim?: boolean },
): Attempt {
  let parsedSteps: any = null;
  try {
    if (row.steps) {
      parsedSteps =
        typeof row.steps === "string" ? JSON.parse(row.steps) : row.steps;
    }
  } catch {
    // Ignore JSON parse error on legacy data
  }

  // If steps holds a structured object payload
  const isObjectPayload =
    parsedSteps &&
    typeof parsedSteps === "object" &&
    !Array.isArray(parsedSteps);

  const flatSteps = Array.isArray(parsedSteps)
    ? parsedSteps.flat()
    : Array.isArray(parsedSteps?.steps)
      ? parsedSteps.steps.flat()
      : [];
  const totalSteps = flatSteps.length;
  const passedSteps = flatSteps.filter(Boolean).length;
  const failedSteps = totalSteps - passedSteps;

  const rawRes = (
    row.result ||
    row.assessment_result ||
    (isObjectPayload && parsedSteps.summary?.result) ||
    (isObjectPayload && parsedSteps.result) ||
    ""
  )
    .trim()
    .toUpperCase();

  const rawStatus = (
    row.attempt_status ||
    (isObjectPayload && (parsedSteps.attempt_status || parsedSteps.status)) ||
    ""
  ).trim();

  const isRunningStatus =
    isRunningAttemptStatusValue(rawStatus) ||
    (!row.ended_at && !row.completed_at && rawRes === "IN PROGRESS");

  const isPass = !isRunningStatus && (rawRes === "PASS" || rawRes === "PASSED");
  const isSpadFail = !isRunningStatus && rawRes === "FAIL_SPAD";
  const isSevereFail = !isRunningStatus && rawRes === "FAIL_SEVERE";
  const isFail = !isRunningStatus && (rawRes === "FAIL" || rawRes === "FAILED" || isSpadFail || isSevereFail);
  const assessment_result = isRunningStatus
    ? "IN PROGRESS"
    : isSpadFail
      ? "FAIL_SPAD"
      : isSevereFail
        ? "FAIL_SEVERE"
        : isPass
          ? "PASS"
          : isFail
            ? "FAIL"
            : "IN PROGRESS";

  let calculatedScore =
    row.score ??
    (isObjectPayload && typeof parsedSteps.score === "number"
      ? parsedSteps.score
      : isObjectPayload && typeof parsedSteps.summary?.score === "number"
        ? parsedSteps.summary.score
        : isObjectPayload && typeof parsedSteps.totalMarks === "number"
          ? parsedSteps.totalMarks
          : undefined);

  if (typeof calculatedScore !== "number") {
    if (totalSteps > 0) {
      calculatedScore = Math.round((passedSteps / totalSteps) * 100);
    } else if (isRunningStatus) {
      calculatedScore = 0;
    } else {
      calculatedScore = isPass ? 100 : 0;
    }
  }

  let performance = isObjectPayload && parsedSteps.performance
    ? parsedSteps.performance
    : undefined;

  if (!performance && (row as any).performance) {
    try {
      performance =
        typeof (row as any).performance === "string"
          ? JSON.parse((row as any).performance)
          : (row as any).performance;
    } catch {
      // ignore
    }
  }

  if (performance) {
    if (
      performance.reaction_time_seconds !== undefined &&
      performance.reaction_time_sec === undefined
    ) {
      performance.reaction_time_sec = performance.reaction_time_seconds;
    } else if (
      performance.reaction_time_sec !== undefined &&
      performance.reaction_time_seconds === undefined
    ) {
      performance.reaction_time_seconds = performance.reaction_time_sec;
    }
  }

  let mistakes: (Mistake | string)[] = [];
  if (isObjectPayload && Array.isArray(parsedSteps.mistakes)) {
    mistakes = parsedSteps.mistakes;
  } else if ((row as any).mistakes) {
    try {
      const parsedMistakes =
        typeof (row as any).mistakes === "string"
          ? JSON.parse((row as any).mistakes)
          : (row as any).mistakes;
      if (Array.isArray(parsedMistakes)) {
        mistakes = parsedMistakes;
      }
    } catch {
      // Keep empty
    }
  }

  const moduleIdNum = Number(row.module_id);
  const moduleName =
    row.module_name ||
    (isObjectPayload && (parsedSteps.module_name || parsedSteps.moduleName)) ||
    MODULE_ID_TO_NAME[moduleIdNum] ||
    `Module ${moduleIdNum}`;

  const startedAtStr =
    row.started_at instanceof Date
      ? row.started_at.toISOString()
      : (isObjectPayload && (parsedSteps.timestamp || parsedSteps.started_at)) ||
        (row.started_at ? String(row.started_at) : new Date().toISOString());

  const completedAtStr = row.ended_at
    ? row.ended_at instanceof Date
      ? row.ended_at.toISOString()
      : String(row.ended_at)
    : row.completed_at
      ? row.completed_at instanceof Date
        ? row.completed_at.toISOString()
        : String(row.completed_at)
      : isObjectPayload && (parsedSteps.completedAt || parsedSteps.completed_at)
        ? String(parsedSteps.completedAt || parsedSteps.completed_at)
        : null;

  const summary: AttemptSummary | undefined = (isObjectPayload && parsedSteps.summary)
    ? parsedSteps.summary
    : (isRunningStatus
      ? {
          result: "IN PROGRESS",
          score: 0,
          is_passed: false,
          critical_failure: false,
          critical_failure_reason: "",
        }
      : {
          result: assessment_result,
          score: calculatedScore ?? 0,
          is_passed: isPass,
          critical_failure: !isPass && calculatedScore === 0,
          critical_failure_reason: "",
        });

  const telemetry = isObjectPayload && parsedSteps.telemetry
    ? parsedSteps.telemetry
    : ((row as any).telemetry
        ? (typeof (row as any).telemetry === "string" ? JSON.parse((row as any).telemetry) : (row as any).telemetry)
        : undefined);

  const lastSeenAtStr =
    toUtcIsoString(row.last_seen_at) ||
    (isObjectPayload ? toUtcIsoString(parsedSteps.last_seen_at || parsedSteps.lastSeenAt) : null);

  const endReasonVal =
    row.end_reason ||
    (isObjectPayload ? parsedSteps.end_reason || parsedSteps.endReason : null) ||
    null;

  const isSlim = Boolean(options?.slim);

  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    user_email: row.user_email || `user_${row.user_id}@railway.gov`,
    user_name: row.user_name || null,
    user_division: row.user_division || null,
    user_designation: row.user_designation || null,
    session_id: isObjectPayload ? parsedSteps.session_id : undefined,
    module_id: moduleIdNum,
    module_name: moduleName,
    moduleName: moduleName,
    attempt_status: isRunningStatus
      ? "Running"
      : (row.attempt_status as any) ||
        (isObjectPayload &&
          (parsedSteps.attempt_status ||
            (parsedSteps.assessmentStatus === "COMPLETED"
              ? "Completed"
              : parsedSteps.assessmentStatus === "FAILED"
                ? "Failed"
                : undefined))) ||
        "Ended",
    assessment_result,
    result: assessment_result,
    score: calculatedScore,
    totalMarks:
      isObjectPayload && typeof parsedSteps.totalMarks === "number"
        ? parsedSteps.totalMarks
        : calculatedScore,
    maxMarks:
      isObjectPayload && typeof parsedSteps.maxMarks === "number"
        ? parsedSteps.maxMarks
        : 100,
    percentage:
      isObjectPayload && typeof parsedSteps.percentage === "number"
        ? parsedSteps.percentage
        : calculatedScore,
    passed: isRunningStatus ? false : isPass,
    assessmentStatus: isRunningStatus
      ? "IN_PROGRESS"
      : isObjectPayload && parsedSteps.assessmentStatus
        ? parsedSteps.assessmentStatus
        : isPass
          ? "COMPLETED"
          : "FAILED",
    summary: isSlim ? undefined : summary,
    performance: isSlim ? undefined : performance,
    telemetry: isSlim ? undefined : telemetry,
    scores_breakdown: isSlim
      ? undefined
      : isObjectPayload
        ? (parsedSteps.scores_breakdown || parsedSteps.scoresBreakdown)
        : (row as any).scores_breakdown
          ? (typeof (row as any).scores_breakdown === "string" ? JSON.parse((row as any).scores_breakdown) : (row as any).scores_breakdown)
          : undefined,
    marksBreakdown: isSlim ? undefined : (isObjectPayload ? parsedSteps.marksBreakdown : undefined),
    performances: isSlim ? undefined : (isObjectPayload ? parsedSteps.performances : undefined),
    mistakes: isSlim ? [] : mistakes,
    signal_records: isSlim ? undefined : (isObjectPayload ? parsedSteps.signal_records : undefined),
    started_at: startedAtStr,
    completed_at: completedAtStr,
    completedAt: completedAtStr,
    last_seen_at: lastSeenAtStr,
    lastSeenAt: lastSeenAtStr,
    end_reason: endReasonVal,
    endReason: endReasonVal,
    timestamp: startedAtStr,
    raw_data: isSlim ? undefined : (isObjectPayload ? parsedSteps : undefined),
  };
}

export function normalizeOptionKey(val: unknown): QuestionOptionKey | null {
  if (typeof val !== "string" && typeof val !== "number") return null;
  const s = String(val).trim().toUpperCase();
  if (s === "A" || s === "OPTION_A" || s === "OPTION A") return "A";
  if (s === "B" || s === "OPTION_B" || s === "OPTION B") return "B";
  if (s === "C" || s === "OPTION_C" || s === "OPTION C") return "C";
  if (s === "D" || s === "OPTION_D" || s === "OPTION D") return "D";
  return null;
}

export function normalizeQuestionLanguage(val: unknown): "en" | "hi" {
  if (typeof val !== "string") return "en";
  const s = val.trim().toLowerCase();
  if (s === "hi" || s === "hindi" || s === "krutidev" || s === "kruti_dev") {
    return "hi";
  }
  return "en";
}

export function mapQuestionRow(row: RawQuestionRow): Question {
  const normalized = normalizeOptionKey(row.correct_option) || "A";
  return {
    id: Number(row.id),
    question_text: row.question_text,
    option_a: row.option_a,
    option_b: row.option_b,
    option_c: row.option_c,
    option_d: row.option_d,
    correct_option: normalized,
    language: normalizeQuestionLanguage(row.language),
    module_id:
      row.module_id !== null && row.module_id !== undefined
        ? Number(row.module_id)
        : null,
    submodule_id: row.submodule_id ? String(row.submodule_id) : null,
    is_active: Boolean(row.is_active),
    created_at:
      formatToIsoString(row.created_at) || new Date().toISOString(),
    updated_at:
      formatToIsoString(row.updated_at) || new Date().toISOString(),
  };
}

export function mapQuestionnaireResultRow(
  row: RawQuestionnaireResultRow,
): QuestionnaireResult {
  let answers: QuestionnaireAnswerRecord[] = [];
  try {
    if (row.answers) {
      const parsed =
        typeof row.answers === "string" ? JSON.parse(row.answers) : row.answers;
      if (Array.isArray(parsed)) {
        answers = parsed;
      }
    }
  } catch {
    answers = [];
  }

  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    user_email: row.user_email || `user_${row.user_id}@railway.gov`,
    user_name: row.user_name || null,
    module_id:
      row.module_id !== null && row.module_id !== undefined
        ? Number(row.module_id)
        : null,
    attempt_id:
      row.attempt_id !== null && row.attempt_id !== undefined
        ? Number(row.attempt_id)
        : null,
    idempotency_key: row.idempotency_key || null,
    correct_answers: Number(row.correct_answers),
    total_questions: Number(row.total_questions),
    score_percentage: Number(row.score_percentage),
    answers,
    submitted_at:
      formatToIsoString(row.submitted_at) || new Date().toISOString(),
  };
}

export function mapEquipmentCatalogRow(
  row: RawEquipmentCatalogRow,
): EquipmentCatalogItem {
  return {
    id: Number(row.id),
    object_id: String(row.object_id),
    equipment_name: row.equipment_name ?? null,
    module_id: Number(row.module_id),
    main_module: String(row.main_module),
    submodule_id: String(row.submodule_id),
    sub_module_name:
      row.sub_module_name ??
      getSubmoduleDisplayName(String(row.submodule_id)) ??
      null,
    is_eligible: Boolean(row.is_eligible),
    catalog_version: row.catalog_version ?? null,
    created_at:
      toUtcIsoString(row.created_at) || new Date().toISOString(),
    updated_at:
      toUtcIsoString(row.updated_at) || new Date().toISOString(),
  };
}

export function mapEquipmentCatalogSyncLogRow(
  row: RawEquipmentCatalogSyncLogRow,
): EquipmentCatalogSyncLog {
  return {
    id: Number(row.id),
    catalog_version: String(row.catalog_version),
    synced_at:
      toUtcIsoString(row.synced_at) || new Date().toISOString(),
    synced_by: row.synced_by ?? null,
    source: row.source ?? null,
    total_items: Number(row.total_items),
    eligible_items: Number(row.eligible_items),
    created_count:
      row.created_count !== null && row.created_count !== undefined
        ? Number(row.created_count)
        : undefined,
    updated_count:
      row.updated_count !== null && row.updated_count !== undefined
        ? Number(row.updated_count)
        : undefined,
    unchanged_count:
      row.unchanged_count !== null && row.unchanged_count !== undefined
        ? Number(row.unchanged_count)
        : undefined,
    marked_ineligible_count:
      row.marked_ineligible_count !== null &&
      row.marked_ineligible_count !== undefined
        ? Number(row.marked_ineligible_count)
        : undefined,
  };
}

export function makeSubmoduleSyncKey(
  moduleId: number,
  submoduleId: string,
): string {
  return `${moduleId}::${submoduleId.trim().toLowerCase()}`;
}

export function computeTotalsBySubmodule(
  catalogItems: EquipmentCatalogItem[],
  syncedSubmodules: Set<string> = new Set(),
): SubmoduleCatalogTotal[] {
  const map = new Map<string, SubmoduleCatalogTotal>();
  for (const item of catalogItems) {
    const key = makeSubmoduleSyncKey(item.module_id, item.submodule_id);
    let entry = map.get(key);
    if (!entry) {
      entry = {
        module_id: item.module_id,
        main_module: item.main_module,
        submodule_id: item.submodule_id,
        eligible_count: 0,
        total_count: 0,
        is_synced: syncedSubmodules.has(key),
      };
      map.set(key, entry);
    }
    entry.total_count += 1;
    if (item.is_eligible) {
      entry.eligible_count += 1;
    }
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      a.module_id - b.module_id ||
      a.submodule_id.localeCompare(b.submodule_id),
  );
}

export function normalizeLegacyModuleFields(
  rawSub?: string | null,
  rawModuleId?: number | null,
  rawMainModule?: string | null,
): {
  module_id: number | null;
  main_module: string;
  submodule_id: string | null;
} {
  const validModuleId =
    rawModuleId !== null &&
    rawModuleId !== undefined &&
    Number.isFinite(Number(rawModuleId))
      ? Number(rawModuleId)
      : null;
  const cleanMain =
    typeof rawMainModule === "string" ? rawMainModule.trim() : "";
  const cleanSub = typeof rawSub === "string" ? rawSub.trim() : "";

  const canonical = cleanSub
    ? (resolveCanonicalSubmodule(cleanSub, validModuleId) ??
        (validModuleId === null ? resolveCanonicalSubmodule(cleanSub) : null))
    : null;

  const resolvedModuleId =
    validModuleId ??
    canonical?.module_id ??
    resolveModuleFromCatalog(null, cleanMain)?.id ??
    null;

  const normalizedSub = cleanSub
    ? (canonical?.submodule_id ??
        normalizeSubmoduleId(cleanSub, resolvedModuleId) ??
        cleanSub)
    : null;

  const normalizedMain = canonical?.main_module ?? cleanMain;

  return {
    module_id: resolvedModuleId,
    main_module: normalizedMain,
    submodule_id: normalizedSub,
  };
}

export function filterModuleSessionEntries(
  entries: ModuleSessionEntry[],
  filters: {
    module_id?: number;
    sub_module?: string;
  },
): ModuleSessionEntry[] {
  let result = entries;
  if (filters.module_id !== undefined) {
    result = result.filter((e) => e.module_id === filters.module_id);
  }
  if (filters.sub_module) {
    const targetSub =
      normalizeSubmoduleId(filters.sub_module, filters.module_id) ??
      filters.sub_module;
    result = result.filter((e) => {
      const normEntry =
        normalizeSubmoduleId(e.sub_module, e.module_id) ?? e.sub_module;
      return normEntry.toLowerCase() === targetSub.toLowerCase();
    });
  }
  return result;
}

export function sanitizeVisitObjectName(
  rawName: string | null | undefined,
  objectId: string,
): string | null {
  if (typeof rawName !== "string") return null;
  const trimmed = rawName.trim();
  if (!trimmed || trimmed === objectId.trim()) return null;
  return trimmed;
}

export function mapObjectVisitRow(row: RawObjectVisitRow): ObjectVisit {
  const objectId = String(row.object_id);
  const norm = normalizeLegacyModuleFields(
    row.submodule_id ?? null,
    Number(row.module_id),
    null,
  );
  return {
    id: Number(row.id),
    attempt_id: Number(row.attempt_id),
    user_id: Number(row.user_id),
    module_id: Number(row.module_id),
    submodule_id: norm.submodule_id,
    object_name: sanitizeVisitObjectName(row.object_name ?? null, objectId),
    object_id: objectId,
    visited_at:
      toUtcIsoString(row.visited_at) || new Date().toISOString(),
  };
}

function buildCatalogLookup(
  catalogItems: EquipmentCatalogItem[],
  syncedSubmodules: Set<string> = new Set(),
) {
  const byModSubObj = new Map<string, EquipmentCatalogItem>();
  const byModObj = new Map<string, EquipmentCatalogItem>();
  const byObjectId = new Map<string, EquipmentCatalogItem>();
  const byObjectIdLower = new Map<string, EquipmentCatalogItem>();
  const eligibleBySub = new Map<string, number>();
  const eligibleByMod = new Map<number, number>();

  for (const item of catalogItems) {
    const cleanId = item.object_id.trim();
    const normSub =
      normalizeSubmoduleId(item.submodule_id, item.module_id) ??
      item.submodule_id;
    byModSubObj.set(
      `${item.module_id}::${normSub.toLowerCase()}::${cleanId.toLowerCase()}`,
      item,
    );
    byModObj.set(`${item.module_id}::${cleanId.toLowerCase()}`, item);
    byObjectId.set(cleanId, item);
    byObjectIdLower.set(cleanId.toLowerCase(), item);
    if (item.is_eligible) {
      const subKey = makeSubmoduleSyncKey(item.module_id, item.submodule_id);
      eligibleBySub.set(subKey, (eligibleBySub.get(subKey) ?? 0) + 1);
      eligibleByMod.set(
        item.module_id,
        (eligibleByMod.get(item.module_id) ?? 0) + 1,
      );
    }
  }

  const findCatalogItem = (
    objectId: string,
    moduleId?: number,
    submoduleId?: string | null,
  ): EquipmentCatalogItem | undefined => {
    const cleanId = objectId.trim();
    const cleanLower = cleanId.toLowerCase();
    if (moduleId !== undefined && submoduleId) {
      const normSub =
        normalizeSubmoduleId(submoduleId, moduleId) ?? submoduleId;
      const scoped = byModSubObj.get(
        `${moduleId}::${normSub.toLowerCase()}::${cleanLower}`,
      );
      if (scoped) return scoped;
    }
    if (moduleId !== undefined) {
      const modScoped = byModObj.get(`${moduleId}::${cleanLower}`);
      if (modScoped) return modScoped;
    }
    return byObjectId.get(cleanId) ?? byObjectIdLower.get(cleanLower);
  };

  const getSubmoduleTotal = (
    moduleId: number,
    submoduleId?: string | null,
  ): number | null => {
    if (!submoduleId) return null;
    const subKey = makeSubmoduleSyncKey(moduleId, submoduleId);
    if (!syncedSubmodules.has(subKey)) return null;
    return eligibleBySub.get(subKey) ?? 0;
  };

  const getParentModuleTotal = (moduleId: number): number | null => {
    const canonicalSubs = CANONICAL_SUBMODULES.filter(
      (s) => s.module_id === moduleId,
    );
    if (canonicalSubs.length === 0) return null;
    const allSynced = canonicalSubs.every((s) =>
      syncedSubmodules.has(makeSubmoduleSyncKey(moduleId, s.submodule_id)),
    );
    if (!allSynced) return null;
    let sum = 0;
    for (const s of canonicalSubs) {
      sum +=
        eligibleBySub.get(makeSubmoduleSyncKey(moduleId, s.submodule_id)) ?? 0;
    }
    return sum;
  };

  return {
    byObjectId,
    findCatalogItem,
    getSubmoduleTotal,
    getParentModuleTotal,
  };
}

export function groupObjectVisitsBySubmodule(
  visits: ObjectVisit[],
  catalogItems: EquipmentCatalogItem[] = [],
  syncedSubmodules: Set<string> = new Set(),
): ModuleObjectVisitSummary[] {
  const { findCatalogItem, getSubmoduleTotal } = buildCatalogLookup(
    catalogItems,
    syncedSubmodules,
  );

  const grouped = new Map<
    string,
    {
      module_id: number;
      submodule_id: string | null;
      items: VisitedObjectItem[];
      seenIds: Set<string>;
    }
  >();

  for (const v of visits) {
    const cat = findCatalogItem(v.object_id, v.module_id, v.submodule_id);
    const effectiveSub =
      normalizeSubmoduleId(v.submodule_id, v.module_id) ||
      (cat && cat.module_id === v.module_id ? cat.submodule_id : null) ||
      getDefaultSubmoduleForModule(v.module_id);
    const equipmentName = cat?.equipment_name ?? null;
    const objectName = v.object_name ?? null;
    const displayName = objectName || equipmentName || v.object_id;

    const groupKey = `${v.module_id}::${(effectiveSub || "").toLowerCase()}`;
    let bucket = grouped.get(groupKey);
    if (!bucket) {
      bucket = {
        module_id: v.module_id,
        submodule_id: effectiveSub,
        items: [],
        seenIds: new Set<string>(),
      };
      grouped.set(groupKey, bucket);
    }
    if (!bucket.seenIds.has(v.object_id)) {
      bucket.seenIds.add(v.object_id);
      bucket.items.push({
        object_id: v.object_id,
        object_name: objectName,
        equipment_name: equipmentName,
        display_name: displayName,
        submodule_id: effectiveSub,
        visited_at: v.visited_at,
      });
    }
  }

  return Array.from(grouped.values())
    .sort(
      (a, b) =>
        a.module_id - b.module_id ||
        (a.submodule_id || "").localeCompare(b.submodule_id || ""),
    )
    .map((bucket) => ({
      module_id: bucket.module_id,
      module_name:
        MODULE_ID_TO_NAME[bucket.module_id] || `Module ${bucket.module_id}`,
      submodule_id: bucket.submodule_id,
      submodule_name: getSubmoduleDisplayName(bucket.submodule_id),
      visited_count: bucket.items.length,
      total_objects: getSubmoduleTotal(bucket.module_id, bucket.submodule_id),
      visited_object_ids: bucket.items.map((i) => i.object_id),
      visited_objects: bucket.items,
    }));
}

export function groupObjectVisitsByModule(
  visits: ObjectVisit[],
  catalogItems: EquipmentCatalogItem[] = [],
  syncedSubmodules: Set<string> = new Set(),
): ModuleObjectVisitSummary[] {
  const { findCatalogItem, getParentModuleTotal } = buildCatalogLookup(
    catalogItems,
    syncedSubmodules,
  );

  const grouped = new Map<
    number,
    {
      module_id: number;
      items: VisitedObjectItem[];
      seenIds: Set<string>;
    }
  >();

  for (const v of visits) {
    const cat = findCatalogItem(v.object_id, v.module_id, v.submodule_id);
    const effectiveSub =
      normalizeSubmoduleId(v.submodule_id, v.module_id) ||
      (cat && cat.module_id === v.module_id ? cat.submodule_id : null) ||
      getDefaultSubmoduleForModule(v.module_id);
    const equipmentName = cat?.equipment_name ?? null;
    const objectName = v.object_name ?? null;
    const displayName = objectName || equipmentName || v.object_id;

    let bucket = grouped.get(v.module_id);
    if (!bucket) {
      bucket = {
        module_id: v.module_id,
        items: [],
        seenIds: new Set<string>(),
      };
      grouped.set(v.module_id, bucket);
    }
    if (!bucket.seenIds.has(v.object_id)) {
      bucket.seenIds.add(v.object_id);
      bucket.items.push({
        object_id: v.object_id,
        object_name: objectName,
        equipment_name: equipmentName,
        display_name: displayName,
        submodule_id: effectiveSub,
        visited_at: v.visited_at,
      });
    }
  }

  return Array.from(grouped.values())
    .sort((a, b) => a.module_id - b.module_id)
    .map((bucket) => ({
      module_id: bucket.module_id,
      module_name:
        MODULE_ID_TO_NAME[bucket.module_id] || `Module ${bucket.module_id}`,
      submodule_id: null,
      submodule_name: null,
      visited_count: bucket.items.length,
      total_objects: getParentModuleTotal(bucket.module_id),
      visited_object_ids: bucket.items.map((i) => i.object_id),
      visited_objects: bucket.items,
    }));
}

export function buildAttemptObjectVisitsSummary(
  attemptId: number,
  visits: ObjectVisit[],
  catalogItems: EquipmentCatalogItem[] = [],
  filterModuleId?: number,
  filterSubmoduleId?: string,
  syncedSubmodules: Set<string> = new Set(),
): AttemptObjectVisitsSummary {
  const { findCatalogItem, getSubmoduleTotal, getParentModuleTotal } =
    buildCatalogLookup(catalogItems, syncedSubmodules);

  const normFilterSub = filterSubmoduleId
    ? normalizeSubmoduleId(filterSubmoduleId, filterModuleId)
    : null;

  const enrichedVisits: ObjectVisit[] = [];
  for (const v of visits) {
    if (filterModuleId !== undefined && v.module_id !== filterModuleId) continue;
    const cat = findCatalogItem(v.object_id, v.module_id, v.submodule_id);
    const effectiveSub =
      normalizeSubmoduleId(v.submodule_id, v.module_id) ||
      (cat && cat.module_id === v.module_id ? cat.submodule_id : null) ||
      getDefaultSubmoduleForModule(v.module_id);
    if (
      normFilterSub &&
      (effectiveSub || "").toLowerCase() !== normFilterSub.toLowerCase()
    ) {
      continue;
    }
    const equipmentName = cat?.equipment_name ?? null;
    const objectName = v.object_name ?? null;
    enrichedVisits.push({
      ...v,
      submodule_id: effectiveSub,
      object_name: objectName,
      equipment_name: equipmentName,
      display_name: objectName || equipmentName || v.object_id,
    });
  }

  const byModule = groupObjectVisitsByModule(
    enrichedVisits,
    catalogItems,
    syncedSubmodules,
  );
  const bySubmodule = groupObjectVisitsBySubmodule(
    enrichedVisits,
    catalogItems,
    syncedSubmodules,
  );
  const visitedObjects: VisitedObjectItem[] = [];
  const seenObj = new Set<string>();
  for (const v of enrichedVisits) {
    const key = `${v.module_id}::${v.object_id}`;
    if (seenObj.has(key)) continue;
    seenObj.add(key);
    visitedObjects.push({
      object_id: v.object_id,
      object_name: v.object_name ?? null,
      equipment_name: v.equipment_name ?? null,
      display_name: v.display_name || v.object_id,
      submodule_id: v.submodule_id ?? null,
      visited_at: v.visited_at,
    });
  }

  let totalObjects: number | null = null;
  if (filterModuleId !== undefined && normFilterSub) {
    totalObjects = getSubmoduleTotal(filterModuleId, normFilterSub);
  } else if (filterModuleId !== undefined) {
    totalObjects = getParentModuleTotal(filterModuleId);
  }

  return {
    attempt_id: attemptId,
    module_id: filterModuleId ?? null,
    module_name:
      filterModuleId !== undefined
        ? MODULE_ID_TO_NAME[filterModuleId] || `Module ${filterModuleId}`
        : null,
    submodule_id: normFilterSub ?? null,
    visited_count: visitedObjects.length,
    total_objects: totalObjects,
    visited_object_ids: visitedObjects.map((o) => o.object_id),
    visited_objects: visitedObjects,
    by_module: byModule,
    by_submodule: bySubmodule,
    visits: enrichedVisits,
  };
}

const INVALID_SESSION_CLOSE_REASONS = new Set([
  "crash_recovered",
  "aborted",
  "unclosed",
  "crash",
  "unknown",
]);

export function isValidClosedModuleSession(entry: ModuleSessionEntry): boolean {
  if (entry.is_open) return false;
  if (!entry.exit_timestamp_utc || !entry.exit_timestamp_utc.trim()) {
    return false;
  }
  if (
    typeof entry.duration_seconds !== "number" ||
    !Number.isFinite(entry.duration_seconds) ||
    entry.duration_seconds < 0
  ) {
    return false;
  }
  const reason = (entry.closed_reason || "").trim().toLowerCase();
  if (reason && INVALID_SESSION_CLOSE_REASONS.has(reason)) {
    return false;
  }
  return true;
}

export function mapModuleSessionEntryRow(
  row: RawModuleSessionEntryRow,
): ModuleSessionEntry {
  const norm = normalizeLegacyModuleFields(
    row.sub_module,
    row.module_id !== null && row.module_id !== undefined
      ? Number(row.module_id)
      : null,
    row.main_module,
  );
  return {
    id: Number(row.id),
    entry_id: String(row.entry_id),
    user_id: Number(row.user_id),
    attempt_id: Number(row.attempt_id),
    module_id: norm.module_id,
    main_module: norm.main_module || String(row.main_module || ""),
    sub_module: norm.submodule_id ?? String(row.sub_module || ""),
    entry_sequence: Number(row.entry_sequence),
    entry_timestamp_utc: String(row.entry_timestamp_utc),
    exit_timestamp_utc: row.exit_timestamp_utc ?? null,
    duration_seconds:
      row.duration_seconds !== null && row.duration_seconds !== undefined
        ? Number(row.duration_seconds)
        : null,
    is_open: Boolean(row.is_open),
    closed_reason: row.closed_reason ?? null,
    created_at:
      toUtcIsoString(row.created_at) || new Date().toISOString(),
    updated_at:
      toUtcIsoString(row.updated_at) || new Date().toISOString(),
  };
}

export function summarizeModuleSessions(
  entries: ModuleSessionEntry[],
): ModuleSessionSummary[] {
  const buckets = new Map<
    string,
    {
      module_id: number | null;
      main_module: string;
      sub_module: string;
      entry_count: number;
      valid_closed_count: number;
      duration_sum: number;
    }
  >();

  for (const e of entries) {
    const resolvedModuleId =
      e.module_id ??
      resolveCanonicalSubmodule(e.sub_module)?.module_id ??
      resolveModuleFromCatalog(null, e.main_module)?.id ??
      null;
    const normalizedSub =
      normalizeSubmoduleId(e.sub_module, resolvedModuleId) ?? e.sub_module;
    const key = `${resolvedModuleId ?? e.main_module.toLowerCase()}::${normalizedSub.toLowerCase()}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        module_id: resolvedModuleId,
        main_module: e.main_module,
        sub_module: normalizedSub,
        entry_count: 0,
        valid_closed_count: 0,
        duration_sum: 0,
      };
      buckets.set(key, b);
    }
    if (b.module_id === null && resolvedModuleId !== null) {
      b.module_id = resolvedModuleId;
    }
    b.entry_count += 1;
    if (isValidClosedModuleSession(e)) {
      b.valid_closed_count += 1;
      b.duration_sum += e.duration_seconds!;
    }
  }

  return Array.from(buckets.values())
    .sort(
      (a, b) =>
        (a.module_id ?? 99) - (b.module_id ?? 99) ||
        a.main_module.localeCompare(b.main_module) ||
        a.sub_module.localeCompare(b.sub_module),
    )
    .map((b) => ({
      module_id: b.module_id,
      main_module: b.main_module,
      sub_module: b.sub_module,
      entry_count: b.entry_count,
      total_duration_seconds:
        b.valid_closed_count > 0
          ? Math.round(b.duration_sum * 100) / 100
          : null,
    }));
}
