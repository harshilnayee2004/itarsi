import bcrypt from "bcryptjs";
import {
  User,
  UserModulePermissions,
  Attempt,
  Mistake,
  AttemptSummary,
  ObjectVisit,
  ModuleObjectVisitSummary,
  AttemptObjectVisitsSummary,
  Question,
  QuestionOptionKey,
  QuestionnaireResult,
  QuestionnaireAnswerRecord,
} from "@/types";
import {
  MODULE_CATALOG,
  MODULE_ID_TO_NAME,
  getModuleTotalObjects,
} from "../constants";
import {
  RawUserRow,
  RawAttemptRow,
  RawObjectVisitRow,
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

export function mapAttemptRow(row: RawAttemptRow): Attempt {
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
    summary,
    performance,
    telemetry,
    scores_breakdown: isObjectPayload
      ? (parsedSteps.scores_breakdown || parsedSteps.scoresBreakdown)
      : (row as any).scores_breakdown
        ? (typeof (row as any).scores_breakdown === "string" ? JSON.parse((row as any).scores_breakdown) : (row as any).scores_breakdown)
        : undefined,
    marksBreakdown: isObjectPayload ? parsedSteps.marksBreakdown : undefined,
    performances: isObjectPayload ? parsedSteps.performances : undefined,
    mistakes,
    signal_records: isObjectPayload ? parsedSteps.signal_records : undefined,
    started_at: startedAtStr,
    completed_at: completedAtStr,
    completedAt: completedAtStr,
    last_seen_at: lastSeenAtStr,
    lastSeenAt: lastSeenAtStr,
    end_reason: endReasonVal,
    endReason: endReasonVal,
    timestamp: startedAtStr,
    raw_data: isObjectPayload ? parsedSteps : undefined,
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

export function mapObjectVisitRow(row: RawObjectVisitRow): ObjectVisit {
  return {
    id: Number(row.id),
    attempt_id: Number(row.attempt_id),
    user_id: Number(row.user_id),
    module_id: Number(row.module_id),
    object_id: String(row.object_id),
    visited_at:
      toUtcIsoString(row.visited_at) || new Date().toISOString(),
  };
}

export function groupObjectVisitsByModule(
  visits: ObjectVisit[],
): ModuleObjectVisitSummary[] {
  const byMod = new Map<number, string[]>();
  for (const v of visits) {
    const list = byMod.get(v.module_id) ?? [];
    if (!list.includes(v.object_id)) {
      list.push(v.object_id);
    }
    byMod.set(v.module_id, list);
  }

  return Array.from(byMod.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([modId, objectIds]) => ({
      module_id: modId,
      module_name: MODULE_ID_TO_NAME[modId] || `Module ${modId}`,
      visited_count: objectIds.length,
      total_objects: getModuleTotalObjects(modId),
      visited_object_ids: objectIds,
    }));
}

export function buildAttemptObjectVisitsSummary(
  attemptId: number,
  visits: ObjectVisit[],
  filterModuleId?: number,
): AttemptObjectVisitsSummary {
  const filteredVisits =
    filterModuleId !== undefined
      ? visits.filter((v) => v.module_id === filterModuleId)
      : visits;
  const byModule = groupObjectVisitsByModule(filteredVisits);
  const visitedIds = filteredVisits.map((v) => v.object_id);

  return {
    attempt_id: attemptId,
    module_id: filterModuleId ?? null,
    module_name:
      filterModuleId !== undefined
        ? MODULE_ID_TO_NAME[filterModuleId] || `Module ${filterModuleId}`
        : null,
    visited_count: visitedIds.length,
    total_objects:
      filterModuleId !== undefined
        ? getModuleTotalObjects(filterModuleId)
        : null,
    visited_object_ids: visitedIds,
    by_module: byModule,
    visits: filteredVisits,
  };
}
