import {
  CANONICAL_SUBMODULES,
  MAIN_MODULE_NAMES,
  validateAndNormalizeCatalogSubmodule,
} from "./constants";

export interface NormalizedCatalogSyncItem {
  object_id: string;
  equipment_name: string | null;
  module_id: number;
  main_module: string;
  submodule_id: string;
  sub_module_name: string | null;
  is_eligible: boolean;
}

export interface CatalogValidationError {
  index: number;
  object_id?: string;
  submodule_id?: string;
  error: string;
}

export interface CatalogSubmodulePreviewCount {
  module_id: number;
  main_module: string;
  submodule_id: string;
  display_name: string;
  eligible: number;
  total: number;
}

export interface CatalogModulePreviewCount {
  module_id: number;
  main_module: string;
  eligible: number;
  total: number;
}

export interface CatalogValidationSummary {
  valid: boolean;
  total_rows: number;
  deduped_items: NormalizedCatalogSyncItem[];
  duplicate_ids: string[];
  missing_name_ids: string[];
  errors: CatalogValidationError[];
  by_module: CatalogModulePreviewCount[];
  by_submodule: CatalogSubmodulePreviewCount[];
}

function parseBooleanFlexible(raw: unknown, defaultVal = true): boolean {
  if (raw === undefined || raw === null || raw === "") return defaultVal;
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase();
    if (["false", "0", "no", "n", "inactive", "ineligible"].includes(clean)) {
      return false;
    }
    if (["true", "1", "yes", "y", "active", "eligible"].includes(clean)) {
      return true;
    }
  }
  return Boolean(raw);
}

function parsePositiveModuleId(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isInteger(n) && n > 0 ? n : null;
    }
  }
  return NaN;
}

export function normalizeAndValidateCatalogItems(
  rawItems: unknown[],
): CatalogValidationSummary {
  const errors: CatalogValidationError[] = [];
  const seenIds = new Set<string>();
  const duplicateSet = new Set<string>();
  const dedupedMap = new Map<string, NormalizedCatalogSyncItem>();

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push({
        index: i,
        error: `items[${i}] must be a JSON object`,
      });
      continue;
    }

    const objectId =
      typeof raw.object_id === "string" && raw.object_id.trim() !== ""
        ? raw.object_id.trim()
        : typeof raw.equipment_id === "string"
          ? raw.equipment_id.trim()
          : "";

    if (!objectId) {
      errors.push({
        index: i,
        error: `items[${i}].object_id (or equipment_id) is required`,
      });
      continue;
    }

    if (seenIds.has(objectId)) {
      duplicateSet.add(objectId);
    } else {
      seenIds.add(objectId);
    }

    const parsedMod = parsePositiveModuleId(raw.module_id);
    if (parsedMod !== null && Number.isNaN(parsedMod)) {
      errors.push({
        index: i,
        object_id: objectId,
        error: `items[${i}].module_id ("${String(raw.module_id)}") is invalid`,
      });
      continue;
    }

    const rawSubmodule =
      typeof raw.submodule_id === "string" && raw.submodule_id.trim() !== ""
        ? raw.submodule_id.trim()
        : typeof raw.sub_module_id === "string" &&
            raw.sub_module_id.trim() !== ""
          ? raw.sub_module_id.trim()
          : typeof raw.sub_module === "string" && raw.sub_module.trim() !== ""
            ? raw.sub_module.trim()
            : typeof raw.sub_module_name === "string" &&
                raw.sub_module_name.trim() !== ""
              ? raw.sub_module_name.trim()
              : "";

    const rawMainModule =
      typeof raw.main_module === "string" && raw.main_module.trim() !== ""
        ? raw.main_module.trim()
        : typeof raw.module_name === "string" && raw.module_name.trim() !== ""
          ? raw.module_name.trim()
          : "";

    const subValidation = validateAndNormalizeCatalogSubmodule(
      rawSubmodule,
      parsedMod,
      rawMainModule,
    );

    if (!subValidation.ok) {
      errors.push({
        index: i,
        object_id: objectId,
        submodule_id: rawSubmodule || undefined,
        error: subValidation.error,
      });
      continue;
    }

    const canonical = subValidation.canonical;
    const equipmentName =
      typeof raw.equipment_name === "string" && raw.equipment_name.trim() !== ""
        ? raw.equipment_name.trim()
        : typeof raw.display_name === "string" && raw.display_name.trim() !== ""
          ? raw.display_name.trim()
          : null;

    const subModuleName =
      typeof raw.sub_module_name === "string" &&
      raw.sub_module_name.trim() !== ""
        ? raw.sub_module_name.trim()
        : rawSubmodule || canonical.display_name;

    const isEligible = parseBooleanFlexible(raw.is_eligible, true);

    dedupedMap.set(objectId, {
      object_id: objectId,
      equipment_name: equipmentName,
      module_id: canonical.module_id,
      main_module:
        MAIN_MODULE_NAMES[canonical.module_id] || canonical.main_module,
      submodule_id: canonical.submodule_id,
      sub_module_name: subModuleName,
      is_eligible: isEligible,
    });
  }

  const dedupedItems = Array.from(dedupedMap.values());
  const missingNameIds = dedupedItems
    .filter((item) => !item.equipment_name)
    .map((item) => item.object_id);

  const modCounts = new Map<number, CatalogModulePreviewCount>();
  const subCounts = new Map<string, CatalogSubmodulePreviewCount>();

  for (const item of dedupedItems) {
    let modEntry = modCounts.get(item.module_id);
    if (!modEntry) {
      modEntry = {
        module_id: item.module_id,
        main_module: item.main_module,
        eligible: 0,
        total: 0,
      };
      modCounts.set(item.module_id, modEntry);
    }
    modEntry.total += 1;
    if (item.is_eligible) modEntry.eligible += 1;

    const subKey = `${item.module_id}::${item.submodule_id}`;
    let subEntry = subCounts.get(subKey);
    if (!subEntry) {
      const def = CANONICAL_SUBMODULES.find(
        (c) => c.submodule_id === item.submodule_id,
      );
      subEntry = {
        module_id: item.module_id,
        main_module: item.main_module,
        submodule_id: item.submodule_id,
        display_name: def?.display_name || item.submodule_id,
        eligible: 0,
        total: 0,
      };
      subCounts.set(subKey, subEntry);
    }
    subEntry.total += 1;
    if (item.is_eligible) subEntry.eligible += 1;
  }

  return {
    valid: errors.length === 0 && dedupedItems.length > 0,
    total_rows: rawItems.length,
    deduped_items: dedupedItems,
    duplicate_ids: Array.from(duplicateSet),
    missing_name_ids: missingNameIds,
    errors,
    by_module: Array.from(modCounts.values()).sort(
      (a, b) => a.module_id - b.module_id,
    ),
    by_submodule: Array.from(subCounts.values()).sort(
      (a, b) =>
        a.module_id - b.module_id ||
        a.submodule_id.localeCompare(b.submodule_id),
    ),
  };
}

function parseCsvRows(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let currentField = "";
  let currentRow: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\n" || (ch === "\r" && next === "\n")) {
      if (ch === "\r") i++;
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else if (ch === "\r") {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField !== "" || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell !== "")) {
      rows.push(currentRow);
    }
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) =>
    h
      .replace(/^\uFEFF/, "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_"),
  );

  return rows.slice(1).map((cells) => {
    const obj: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      if (headers[j]) {
        obj[headers[j]] = cells[j] ?? "";
      }
    }
    return obj;
  });
}

export interface ParsedCatalogUpload {
  catalog_version?: string;
  replace_missing_as_ineligible?: boolean;
  is_complete_sync?: boolean;
  raw_items: unknown[];
  parse_error?: string;
}

export function parseCatalogExportText(
  content: string,
  fileName?: string,
): ParsedCatalogUpload {
  const trimmed = content.trim();
  if (!trimmed) {
    return { raw_items: [], parse_error: "Catalog input is empty." };
  }

  const looksCsv =
    fileName?.toLowerCase().endsWith(".csv") ||
    (!trimmed.startsWith("{") && !trimmed.startsWith("["));

  if (looksCsv) {
    const csvItems = parseCsvRows(trimmed);
    if (csvItems.length === 0) {
      return {
        raw_items: [],
        parse_error:
          "CSV must contain a header row (e.g., object_id/equipment_id, equipment_name/display_name, submodule_id/sub_module_id, is_eligible) and at least one data row.",
      };
    }
    return { raw_items: csvItems };
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      return { raw_items: parsed };
    }
    if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      const directList =
        (Array.isArray(obj.items) && obj.items) ||
        (Array.isArray(obj.objects) && obj.objects) ||
        (Array.isArray(obj.entries) && obj.entries) ||
        (Array.isArray(obj.equipment) && obj.equipment);

      const rawItems: unknown[] = directList || [];
      if (rawItems.length === 0 && Array.isArray(obj.modules)) {
        for (const mod of obj.modules as Array<Record<string, unknown>>) {
          if (mod && Array.isArray(mod.items)) {
            for (const subItem of mod.items) {
              rawItems.push(
                subItem && typeof subItem === "object"
                  ? {
                      module_id: mod.module_id,
                      main_module: mod.main_module ?? mod.module_name,
                      submodule_id: mod.submodule_id ?? mod.sub_module_id,
                      ...(subItem as Record<string, unknown>),
                    }
                  : subItem,
              );
            }
          }
        }
      }

      if (rawItems.length === 0) {
        return {
          raw_items: [],
          parse_error:
            "JSON object must contain a non-empty `items` (or `objects`/`entries`/`modules`) array.",
        };
      }

      return {
        catalog_version:
          typeof obj.catalog_version === "string"
            ? obj.catalog_version
            : undefined,
        replace_missing_as_ineligible:
          typeof obj.replace_missing_as_ineligible === "boolean"
            ? obj.replace_missing_as_ineligible
            : undefined,
        is_complete_sync:
          typeof obj.is_complete_sync === "boolean"
            ? obj.is_complete_sync
            : undefined,
        raw_items: rawItems,
      };
    }

    return {
      raw_items: [],
      parse_error:
        "Catalog JSON must be an object with `items` or a JSON array.",
    };
  } catch (err) {
    return {
      raw_items: [],
      parse_error: `Invalid JSON format: ${err instanceof Error ? err.message : "parse error"}`,
    };
  }
}
