export interface ExtractedObjectVisitInput {
  object_id: string;
  object_name: string | null;
  submodule_id: string | null;
  visited_at?: string;
}

const OBJECT_NAME_KEYS = [
  "object_name",
  "objectName",
  "equipment_name",
  "equipmentName",
  "display_name",
  "displayName",
  "name",
  "label",
  "title",
] as const;

const OBJECT_ID_KEYS = [
  "object_id",
  "objectId",
  "equipment_id",
  "equipmentId",
  "id",
] as const;

export function sanitizeUnityObjectName(
  rawName: unknown,
  objectId: string,
): string | null {
  if (typeof rawName !== "string") return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;
  if (trimmed === objectId.trim()) return null;
  return trimmed;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

export function extractObjectIdFromRecord(
  record: Record<string, unknown> | null | undefined,
): string {
  if (!record || typeof record !== "object") return "";
  for (const key of OBJECT_ID_KEYS) {
    const val = record[key];
    if (typeof val === "string" && val.trim() !== "") {
      return val.trim();
    }
  }
  const nested = asRecord(record.object);
  if (nested) {
    return extractObjectIdFromRecord(nested);
  }
  return "";
}

export function extractObjectNameFromRecord(
  record: Record<string, unknown> | null | undefined,
  objectId: string,
): string | null {
  if (!record || typeof record !== "object") return null;
  for (const key of OBJECT_NAME_KEYS) {
    const cleaned = sanitizeUnityObjectName(record[key], objectId);
    if (cleaned) return cleaned;
  }
  const nested = asRecord(record.object);
  if (nested) {
    return extractObjectNameFromRecord(nested, objectId);
  }
  return null;
}

export function extractSubmoduleFromRecord(
  record: Record<string, unknown> | null | undefined,
): string | null {
  if (!record || typeof record !== "object") return null;
  const nested = asRecord(record.object);
  const raw =
    record.submodule_id ??
    record.submoduleId ??
    record.sub_module_id ??
    record.sub_module ??
    record.subModule ??
    nested?.submodule_id ??
    nested?.submoduleId;
  return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
}

export function extractVisitedObjectsFromPayload(
  body: Record<string, unknown>,
): ExtractedObjectVisitInput[] {
  const listCandidate = Array.isArray(body.visited_objects)
    ? body.visited_objects
    : Array.isArray(body.objects)
      ? body.objects
      : Array.isArray(body.items)
        ? body.items
        : Array.isArray(body.visits)
          ? body.visits
          : null;

  if (listCandidate) {
    const results: ExtractedObjectVisitInput[] = [];
    for (const entry of listCandidate) {
      if (typeof entry === "string") {
        const cleanId = entry.trim();
        if (cleanId) {
          results.push({
            object_id: cleanId,
            object_name: null,
            submodule_id: extractSubmoduleFromRecord(body),
            visited_at:
              typeof body.visited_at === "string" ? body.visited_at : undefined,
          });
        }
        continue;
      }
      const rec = asRecord(entry);
      if (!rec) continue;
      const objId = extractObjectIdFromRecord(rec);
      if (!objId) continue;
      results.push({
        object_id: objId,
        object_name: extractObjectNameFromRecord(rec, objId),
        submodule_id:
          extractSubmoduleFromRecord(rec) ?? extractSubmoduleFromRecord(body),
        visited_at:
          typeof rec.visited_at === "string"
            ? rec.visited_at
            : typeof body.visited_at === "string"
              ? body.visited_at
              : undefined,
      });
    }
    return results;
  }

  const singleId = extractObjectIdFromRecord(body);
  if (!singleId) return [];

  return [
    {
      object_id: singleId,
      object_name: extractObjectNameFromRecord(body, singleId),
      submodule_id: extractSubmoduleFromRecord(body),
      visited_at:
        typeof body.visited_at === "string" ? body.visited_at : undefined,
    },
  ];
}
