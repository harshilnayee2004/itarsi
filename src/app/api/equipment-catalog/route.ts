import { NextResponse } from "next/server";
import { parsePositiveIntId } from "@/lib/attemptLifecycle";
import { requireAuthenticatedUser } from "@/lib/authSession";
import {
  normalizeSubmoduleId,
  resolveCanonicalSubmodule,
  resolveModuleFromCatalog,
} from "@/lib/constants";
import { getEquipmentCatalog } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { user, errorResponse } = await requireAuthenticatedUser(request);
    if (errorResponse) return errorResponse;
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required. Please log in." },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const moduleIdParam = searchParams.get("module_id");
    const submoduleParam =
      searchParams.get("submodule_id") ?? searchParams.get("sub_module");
    const eligibleOnlyParam = searchParams.get("eligible_only");

    let moduleId: number | undefined;
    if (moduleIdParam !== null && moduleIdParam.trim() !== "") {
      const parsedMod = parsePositiveIntId(moduleIdParam);
      if (!parsedMod) {
        return NextResponse.json(
          { error: "module_id must be a positive integer" },
          { status: 400 },
        );
      }
      if (!resolveModuleFromCatalog(parsedMod)) {
        return NextResponse.json(
          { error: `Module with ID ${parsedMod} not found in catalog` },
          { status: 404 },
        );
      }
      moduleId = parsedMod;
    }

    let submoduleId: string | undefined;
    if (submoduleParam !== null && submoduleParam.trim() !== "") {
      const canonical = resolveCanonicalSubmodule(submoduleParam, moduleId);
      if (moduleId === undefined && canonical) {
        moduleId = canonical.module_id;
      }
      submoduleId =
        normalizeSubmoduleId(submoduleParam, moduleId) ?? submoduleParam.trim();
    }

    const eligibleOnly =
      eligibleOnlyParam === "true" || eligibleOnlyParam === "1";

    const data = await getEquipmentCatalog({
      module_id: moduleId,
      submodule_id: submoduleId,
      eligible_only: eligibleOnly,
    });

    const latestSyncForCaller = data.latest_sync
      ? user.role === "admin"
        ? data.latest_sync
        : {
            id: data.latest_sync.id,
            catalog_version: data.latest_sync.catalog_version,
            synced_at: data.latest_sync.synced_at,
            synced_by: null,
            source: data.latest_sync.source ?? null,
            total_items: data.latest_sync.total_items,
            eligible_items: data.latest_sync.eligible_items,
          }
      : null;

    return NextResponse.json({
      items: data.items.map((item) => ({
        object_id: item.object_id,
        equipment_name: item.equipment_name,
        module_id: item.module_id,
        main_module: item.main_module,
        submodule_id: item.submodule_id,
        sub_module_name: item.sub_module_name ?? null,
        is_eligible: item.is_eligible,
        catalog_version: item.catalog_version,
      })),
      totals_by_submodule: data.totals_by_submodule,
      catalog_version: data.catalog_version,
      latest_sync: latestSyncForCaller,
      ...(user.role === "admin" ? { sync_logs: data.sync_logs } : {}),
    });
  } catch (error) {
    console.error("GET /api/equipment-catalog error:", error);
    return NextResponse.json(
      { error: "Failed to load equipment catalog" },
      { status: 500 },
    );
  }
}
