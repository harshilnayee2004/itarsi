import { resolveCanonicalSubmodule } from "@/lib/constants";

export const OFFICIAL_SUBMODULE_TOTALS: Record<string, number> = {
  Interior: 103,
  Exterior_Top: 57,
  Exterior_Right: 53,
  Exterior_Front: 20,
  Exterior_Under_Frame: 218,
  Starting_Procedure: 8,
  Node_Information: 8,
  Machine_Room_1: 28,
  Machine_Room_2: 22,
};

export interface SubmoduleTotalResolution {
  submoduleId: string | null;
  total: number | null;
  isExpected: boolean;
}

export function resolveSubmoduleTotal(
  submodule?: string | null,
  catalogCount?: number | null,
  isCatalogFullySynced = true,
): SubmoduleTotalResolution {
  const canonical = submodule ? resolveCanonicalSubmodule(submodule) : null;
  const normalizedKey = canonical?.submodule_id ?? null;

  if (!normalizedKey || !(normalizedKey in OFFICIAL_SUBMODULE_TOTALS)) {
    return {
      submoduleId: normalizedKey,
      total: null,
      isExpected: false,
    };
  }

  if (
    isCatalogFullySynced &&
    typeof catalogCount === "number" &&
    Number.isFinite(catalogCount) &&
    catalogCount > 0
  ) {
    return {
      submoduleId: normalizedKey,
      total: Math.trunc(catalogCount),
      isExpected: false,
    };
  }

  return {
    submoduleId: normalizedKey,
    total: OFFICIAL_SUBMODULE_TOTALS[normalizedKey],
    isExpected: true,
  };
}

export function getSubmoduleTotal(
  submodule?: string | null,
  catalogCount?: number | null,
  isCatalogFullySynced = true,
): number | null {
  return resolveSubmoduleTotal(submodule, catalogCount, isCatalogFullySynced)
    .total;
}

export function getVisitPercentage(
  visitedCount: number,
  totalObjects?: number | null,
): number | null {
  if (
    typeof totalObjects !== "number" ||
    !Number.isFinite(totalObjects) ||
    totalObjects <= 0
  ) {
    return null;
  }
  const safeVisited = Math.max(0, visitedCount);
  return Math.min(100, Math.round((safeVisited / totalObjects) * 100));
}
