import {
  getDefaultSubmoduleForModule,
  getSubmoduleDisplayName,
  MAIN_MODULE_NAMES,
  MODULE_ID_TO_NAME,
  normalizeSubmoduleId,
} from "@/lib/constants";
import { sanitizeUnityObjectName } from "@/lib/objectVisitIngest";
import {
  getVisitPercentage,
  resolveSubmoduleTotal,
} from "@/lib/submoduleTotals";
import type {
  Attempt,
  ModuleObjectVisitSummary,
  ModuleSessionSummary,
  VisitedObjectItem,
} from "@/types";

const SUBMODULE_PREFIXES = [
  "EXT_UNDER_FRAME_",
  "MACHINE_ROOM_1_",
  "MACHINE_ROOM_2_",
  "EXT_FRONT_",
  "EXT_RIGHT_",
  "EXT_LEFT_",
  "STARTING_",
  "INT_INST_",
  "EXT_TOP_",
  "INT_ENV_",
  "EXT_UF_",
  "INT_C_",
  "START_",
  "NODE_",
  "EXT_",
  "INT_",
  "MR1_",
  "MR2_",
] as const;

const UPPERCASE_ACRONYMS = new Set([
  "CBC",
  "IV",
  "SPM",
  "ZLI",
  "TCAS",
  "MCB",
  "VCB",
  "HB",
  "TMB",
  "OCB",
  "SR",
  "MRB",
  "BUR",
  "SCMRB",
  "LED",
  "AC",
  "DC",
  "PT",
  "CT",
  "TM",
  "LP",
  "ALP",
  "FB",
  "MR",
]);

function formatEquipmentToken(rawToken: string): string {
  const token = rawToken.trim();
  if (!token) return "";

  const upper = token.toUpperCase();
  const lettersOnly = upper.replace(/[^A-Z]/g, "");
  if (lettersOnly.length === 0) {
    return token;
  }

  const alphaPrefixMatch = upper.match(/^([A-Z]+)[0-9]+$/);
  const alphaPrefix = alphaPrefixMatch ? alphaPrefixMatch[1] : null;

  if (
    UPPERCASE_ACRONYMS.has(upper) ||
    (alphaPrefix && UPPERCASE_ACRONYMS.has(alphaPrefix))
  ) {
    return upper;
  }

  if (
    lettersOnly.length >= 1 &&
    lettersOnly.length <= 4 &&
    !/[AEIOU]/.test(lettersOnly)
  ) {
    return upper;
  }

  return token
    .toLowerCase()
    .replace(/[a-z]+/, (seg) => seg.charAt(0).toUpperCase() + seg.slice(1));
}

export function getEquipmentLabel(
  objectId?: string | null,
  catalogName?: string | null,
): { label: string; isFallback: boolean } {
  const cleanCatalog =
    typeof catalogName === "string" ? catalogName.trim() : "";
  if (cleanCatalog.length > 0) {
    return { label: cleanCatalog, isFallback: false };
  }

  const cleanId = typeof objectId === "string" ? objectId.trim() : "";
  if (!cleanId) {
    return { label: "Unknown object", isFallback: true };
  }

  let remainder = cleanId.replace(/^wap7_/i, "");
  const remainderUpper = remainder.toUpperCase();

  for (const prefix of SUBMODULE_PREFIXES) {
    if (remainderUpper.startsWith(prefix)) {
      remainder = remainder.slice(prefix.length);
      break;
    }
  }

  const words = remainder
    .split("_")
    .map(formatEquipmentToken)
    .filter((w) => w.length > 0);

  if (words.length === 0) {
    const fallbackWords = cleanId
      .replace(/^wap7_/i, "")
      .split("_")
      .map(formatEquipmentToken)
      .filter((w) => w.length > 0);
    return {
      label:
        fallbackWords.length > 0 ? fallbackWords.join(" ") : "Unknown object",
      isFallback: true,
    };
  }

  return { label: words.join(" "), isFallback: true };
}

export function resolveVisitedObjectLabel(
  item: Pick<
    VisitedObjectItem,
    "object_id" | "object_name" | "equipment_name" | "display_name"
  >,
): { label: string; isFallback: boolean } {
  const objectId = (item.object_id || "").trim();

  // Priority (a): Exact name sent by Unity for that visit (verbatim, never shortened/rewritten)
  const unityName = sanitizeUnityObjectName(item.object_name ?? null, objectId);
  if (unityName) {
    return { label: unityName, isFallback: false };
  }

  // Priority (b): Catalog name for that ID
  const catalogName = sanitizeUnityObjectName(
    item.equipment_name ?? null,
    objectId,
  );
  if (catalogName) {
    return { label: catalogName, isFallback: false };
  }

  const altDisplay = sanitizeUnityObjectName(
    item.display_name ?? null,
    objectId,
  );
  if (altDisplay) {
    return { label: altDisplay, isFallback: false };
  }

  // Priority (c): Auto-generated fallback (used last)
  return getEquipmentLabel(item.object_id, null);
}

export interface DisplaySubmoduleActivityRow extends ModuleObjectVisitSummary {
  display_title: string;
  entry_count: number;
  total_duration_seconds: number | null;
  catalog_total_objects: number | null;
  catalog_synced: boolean;
  is_expected_total: boolean;
  exceeds_expected_total: boolean;
  percentage: number | null;
}

export function formatTimeSpentLabel(durationSeconds?: number | null): string {
  if (
    typeof durationSeconds !== "number" ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0
  ) {
    return "Time Spent: Not Recorded";
  }

  const totalSec = Math.round(durationSeconds);
  if (totalSec <= 0) {
    return "Time Spent: Not Recorded";
  }

  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (hours > 0) {
    return `Time Spent: ${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return `Time Spent: ${minutes}m ${seconds}s`;
  }
  return `Time Spent: ${seconds}s`;
}

export function formatObjectsVisitedLabel(
  entry: Pick<ModuleObjectVisitSummary, "visited_count" | "total_objects">,
): string {
  const visited = Math.max(0, Number(entry.visited_count) || 0);
  const totalDisplay =
    typeof entry.total_objects === "number" &&
    Number.isFinite(entry.total_objects)
      ? entry.total_objects
      : "Not available";
  return `Objects visited: ${visited} / ${totalDisplay}`;
}

export function formatPdfVisitedSummary(
  entry: Pick<ModuleObjectVisitSummary, "visited_count" | "total_objects"> & {
    percentage?: number | null;
  },
): string {
  const visited = Math.max(0, Number(entry.visited_count) || 0);
  if (
    typeof entry.total_objects !== "number" ||
    !Number.isFinite(entry.total_objects)
  ) {
    return `Visited ${visited} (total not available)`;
  }
  const pct =
    entry.percentage ?? getVisitPercentage(visited, entry.total_objects);
  return pct !== null
    ? `Visited ${visited} of ${entry.total_objects} (${pct}%)`
    : `Visited ${visited} of ${entry.total_objects}`;
}

function buildRowKey(moduleId: number, submoduleId?: string | null): string {
  const norm =
    normalizeSubmoduleId(submoduleId, moduleId) ??
    getDefaultSubmoduleForModule(moduleId) ??
    "default";
  return `${moduleId}::${norm.toLowerCase()}`;
}

function formatSubmoduleTitle(
  moduleId: number,
  moduleName: string,
  submoduleId?: string | null,
  submoduleName?: string | null,
): string {
  const mainName = MAIN_MODULE_NAMES[moduleId] || moduleName;
  const subLabel =
    submoduleName ||
    (submoduleId ? getSubmoduleDisplayName(submoduleId) : null);
  if (!subLabel) return mainName;
  if (subLabel.toLowerCase() === mainName.toLowerCase()) {
    return subLabel;
  }
  return `${mainName} — ${subLabel}`;
}

export function getDisplayObjectVisits(
  attempt: Attempt,
): DisplaySubmoduleActivityRow[] {
  const sessions = attempt.module_sessions ?? [];
  const sessionMap = new Map<string, ModuleSessionSummary>();
  for (const s of sessions) {
    const modId = s.module_id ?? 0;
    const key = buildRowKey(modId, s.sub_module);
    sessionMap.set(key, s);
  }

  const visitEntries = attempt.object_visits ?? [];
  const rows: DisplaySubmoduleActivityRow[] = [];
  const usedSessionKeys = new Set<string>();

  for (const entry of visitEntries) {
    const resolvedSub =
      entry.submodule_id ??
      getDefaultSubmoduleForModule(entry.module_id) ??
      null;
    const key = buildRowKey(entry.module_id, resolvedSub);
    let matchedSession = sessionMap.get(key);
    if (!matchedSession && !resolvedSub) {
      matchedSession = sessions.find((s) => s.module_id === entry.module_id);
      if (matchedSession) {
        usedSessionKeys.add(
          buildRowKey(matchedSession.module_id ?? 0, matchedSession.sub_module),
        );
      }
    } else if (matchedSession) {
      usedSessionKeys.add(key);
    }

    const subDisplay =
      entry.submodule_name ||
      (resolvedSub ? getSubmoduleDisplayName(resolvedSub) : null);

    const rawItems: VisitedObjectItem[] =
      entry.visited_objects && entry.visited_objects.length > 0
        ? entry.visited_objects
        : entry.visited_object_ids.map((id) => ({
            object_id: id,
            object_name: null,
            equipment_name: null,
            display_name: id,
            submodule_id: resolvedSub,
            visited_at: "",
          }));

    const seenIds = new Set<string>();
    const visitedObjects: VisitedObjectItem[] = [];
    for (const item of rawItems) {
      const cleanId = (item.object_id || "").trim();
      if (!cleanId || seenIds.has(cleanId)) continue;
      seenIds.add(cleanId);
      visitedObjects.push(item);
    }

    const uniqueVisitedCount =
      visitedObjects.length > 0
        ? visitedObjects.length
        : Math.max(0, Number(entry.visited_count) || 0);

    const isCatalogSynced =
      typeof entry.total_objects === "number" &&
      Number.isFinite(entry.total_objects) &&
      entry.total_objects > 0;

    const totalResolution = resolveSubmoduleTotal(
      resolvedSub,
      entry.total_objects,
      isCatalogSynced,
    );
    const resolvedTotal = totalResolution.total;
    const exceedsTotal =
      typeof resolvedTotal === "number" && uniqueVisitedCount > resolvedTotal;

    rows.push({
      ...entry,
      submodule_id: resolvedSub,
      submodule_name: subDisplay,
      visited_count: uniqueVisitedCount,
      total_objects: resolvedTotal,
      visited_object_ids: visitedObjects.map((i) => i.object_id),
      visited_objects: visitedObjects,
      display_title: formatSubmoduleTitle(
        entry.module_id,
        entry.module_name,
        resolvedSub,
        subDisplay,
      ),
      entry_count: matchedSession?.entry_count ?? 0,
      total_duration_seconds: matchedSession?.total_duration_seconds ?? null,
      catalog_total_objects: entry.total_objects ?? null,
      catalog_synced: isCatalogSynced,
      is_expected_total: totalResolution.isExpected,
      exceeds_expected_total: exceedsTotal,
      percentage: getVisitPercentage(uniqueVisitedCount, resolvedTotal),
    });
  }

  for (const s of sessions) {
    const modId = s.module_id ?? 0;
    const key = buildRowKey(modId, s.sub_module);
    if (usedSessionKeys.has(key)) continue;

    const subId = normalizeSubmoduleId(s.sub_module, modId) ?? s.sub_module;
    const subDisplay = getSubmoduleDisplayName(subId) || s.sub_module;
    const modName = (modId ? MODULE_ID_TO_NAME[modId] : null) || s.main_module;
    const totalResolution = resolveSubmoduleTotal(subId, null, false);

    rows.push({
      module_id: modId,
      module_name: modName,
      submodule_id: subId,
      submodule_name: subDisplay,
      visited_count: 0,
      total_objects: totalResolution.total,
      visited_object_ids: [],
      visited_objects: [],
      display_title: formatSubmoduleTitle(modId, modName, subId, subDisplay),
      entry_count: s.entry_count,
      total_duration_seconds: s.total_duration_seconds,
      catalog_total_objects: null,
      catalog_synced: false,
      is_expected_total: totalResolution.isExpected,
      exceeds_expected_total: false,
      percentage: getVisitPercentage(0, totalResolution.total),
    });
  }

  if (rows.length > 0) {
    return rows;
  }

  const fallbackModId = Number(attempt.module_id) || 1;
  const fallbackSub = getDefaultSubmoduleForModule(fallbackModId);
  const fallbackSubName = fallbackSub
    ? getSubmoduleDisplayName(fallbackSub)
    : null;
  const fallbackModName =
    attempt.module_name ||
    MODULE_ID_TO_NAME[fallbackModId] ||
    `Module ${fallbackModId}`;
  const fallbackTotalRes = resolveSubmoduleTotal(fallbackSub, null, false);

  return [
    {
      module_id: fallbackModId,
      module_name: fallbackModName,
      submodule_id: fallbackSub,
      submodule_name: fallbackSubName,
      visited_count: 0,
      total_objects: fallbackTotalRes.total,
      visited_object_ids: [],
      visited_objects: [],
      display_title: formatSubmoduleTitle(
        fallbackModId,
        fallbackModName,
        fallbackSub,
        fallbackSubName,
      ),
      entry_count: 0,
      total_duration_seconds: null,
      catalog_total_objects: null,
      catalog_synced: false,
      is_expected_total: fallbackTotalRes.isExpected,
      exceeds_expected_total: false,
      percentage: getVisitPercentage(0, fallbackTotalRes.total),
    },
  ];
}
