import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/authSession";
import {
  MAIN_MODULE_NAMES,
  resolveCanonicalSubmodule,
  resolveModuleFromCatalog,
  normalizeSubmoduleId,
} from "@/lib/constants";
import { syncEquipmentCatalog } from "@/lib/db";
import { parseJsonBodySafe, parsePositiveIntId } from "@/lib/attemptLifecycle";

export async function POST(request: Request) {
  const ROUTE = "POST /api/equipment-catalog/sync";
  try {
    const { user: adminUser, errorResponse } = await requireAdminUser(request);
    if (errorResponse || !adminUser) return errorResponse!;

    const { body, errorResponse: parseErr } = await parseJsonBodySafe(
      request,
      ROUTE,
    );
    if (parseErr || !body) return parseErr!;

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "items must be a non-empty array of equipment items" },
        { status: 400 },
      );
    }

    const catalogVersion =
      body.catalog_version !== undefined &&
      body.catalog_version !== null &&
      String(body.catalog_version).trim() !== ""
        ? String(body.catalog_version).trim()
        : `sync-${new Date().toISOString()}`;

    const replaceMissingAsIneligible = Boolean(
      body.replace_missing_as_ineligible,
    );
    const isCompleteSync =
      body.is_complete_sync === undefined
        ? true
        : Boolean(body.is_complete_sync);

    const dedupedByObjectId = new Map<
      string,
      {
        object_id: string;
        equipment_name: string | null;
        module_id: number;
        main_module: string;
        submodule_id: string;
        is_eligible: boolean;
      }
    >();

    for (let i = 0; i < body.items.length; i++) {
      const raw = body.items[i] as Record<string, any> | null;
      if (!raw || typeof raw !== "object") {
        return NextResponse.json(
          { error: `items[${i}] must be an object` },
          { status: 400 },
        );
      }

      const objectId =
        typeof raw.object_id === "string" && raw.object_id.trim() !== ""
          ? raw.object_id.trim()
          : typeof raw.equipment_id === "string"
            ? raw.equipment_id.trim()
            : "";
      if (!objectId) {
        return NextResponse.json(
          { error: `items[${i}].object_id (or equipment_id) is required` },
          { status: 400 },
        );
      }

      let moduleId: number | null = null;
      if (raw.module_id !== undefined && raw.module_id !== null) {
        moduleId = parsePositiveIntId(raw.module_id);
        if (!moduleId || !resolveModuleFromCatalog(moduleId)) {
          return NextResponse.json(
            { error: `items[${i}].module_id (${raw.module_id}) is invalid` },
            { status: 400 },
          );
        }
      }

      const rawSubmodule =
        typeof raw.submodule_id === "string"
          ? raw.submodule_id
          : typeof raw.sub_module === "string"
            ? raw.sub_module
            : null;
      const rawMainModule =
        typeof raw.main_module === "string" ? raw.main_module.trim() : "";

      const canonical = resolveCanonicalSubmodule(rawSubmodule, moduleId);
      if (!moduleId && canonical) {
        moduleId = canonical.module_id;
      }
      if (!moduleId && rawMainModule) {
        const modByMain = resolveModuleFromCatalog(null, rawMainModule);
        if (modByMain) moduleId = modByMain.id;
      }

      if (!moduleId) {
        return NextResponse.json(
          {
            error: `items[${i}].module_id could not be resolved`,
          },
          { status: 400 },
        );
      }

      const normalizedSub =
        canonical?.submodule_id ??
        normalizeSubmoduleId(rawSubmodule, moduleId) ??
        null;

      if (!normalizedSub) {
        return NextResponse.json(
          { error: `items[${i}].submodule_id is required` },
          { status: 400 },
        );
      }

      const mainModule =
        canonical?.main_module ||
        rawMainModule ||
        MAIN_MODULE_NAMES[moduleId] ||
        resolveModuleFromCatalog(moduleId)?.name ||
        `Module ${moduleId}`;

      const equipmentName =
        typeof raw.equipment_name === "string" && raw.equipment_name.trim() !== ""
          ? raw.equipment_name.trim()
          : typeof raw.display_name === "string" && raw.display_name.trim() !== ""
            ? raw.display_name.trim()
            : null;

      const isEligible =
        raw.is_eligible === undefined ? true : Boolean(raw.is_eligible);

      dedupedByObjectId.set(objectId, {
        object_id: objectId,
        equipment_name: equipmentName,
        module_id: moduleId,
        main_module: mainModule,
        submodule_id: normalizedSub,
        is_eligible: isEligible,
      });
    }

    const result = await syncEquipmentCatalog({
      catalog_version: catalogVersion,
      synced_by: adminUser.email,
      replace_missing_as_ineligible: replaceMissingAsIneligible,
      is_complete_sync: isCompleteSync,
      items: Array.from(dedupedByObjectId.values()),
    });

    const warnings =
      result.items_without_name.length > 0
        ? [
            {
              code: "MISSING_EQUIPMENT_NAME",
              message: `${result.items_without_name.length} synced item(s) have no readable equipment_name saved; raw object_id will be used as fallback until names are synced.`,
              object_ids: result.items_without_name,
            },
          ]
        : [];

    return NextResponse.json({
      success: true,
      ...result,
      warnings,
    });
  } catch (error) {
    console.error("POST /api/equipment-catalog/sync error:", error);
    return NextResponse.json(
      { error: "Failed to sync equipment catalog" },
      { status: 500 },
    );
  }
}
