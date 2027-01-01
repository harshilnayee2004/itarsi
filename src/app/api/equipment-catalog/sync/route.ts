import { NextResponse } from "next/server";
import { parseJsonBodySafe } from "@/lib/attemptLifecycle";
import { authorizeCatalogSyncRequest } from "@/lib/authSession";
import { normalizeAndValidateCatalogItems } from "@/lib/catalogImport";
import { syncEquipmentCatalog } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ROUTE = "POST /api/equipment-catalog/sync";
  try {
    const auth = await authorizeCatalogSyncRequest(request);
    if (!auth.authorized) return auth.errorResponse;

    const { body, errorResponse: parseErr } = await parseJsonBodySafe(
      request,
      ROUTE,
    );
    if (parseErr) return parseErr;
    if (!body) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 },
      );
    }

    const rawItems = Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.objects)
        ? body.objects
        : Array.isArray(body.entries)
          ? body.entries
          : null;

    if (!rawItems || rawItems.length === 0) {
      return NextResponse.json(
        { error: "items must be a non-empty array of equipment items" },
        { status: 400 },
      );
    }

    const validation = normalizeAndValidateCatalogItems(rawItems);
    if (validation.errors.length > 0) {
      return NextResponse.json(
        {
          error: `Catalog validation failed: ${validation.errors.length} invalid, unknown, or conflicting submodule item(s).`,
          errors: validation.errors,
        },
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

    const result = await syncEquipmentCatalog({
      catalog_version: catalogVersion,
      synced_by: auth.syncedBy,
      source: auth.source,
      replace_missing_as_ineligible: replaceMissingAsIneligible,
      is_complete_sync: isCompleteSync,
      items: validation.deduped_items,
    });

    const warnings: Array<{
      code: string;
      message: string;
      object_ids: string[];
    }> = [];

    if (result.items_without_name.length > 0) {
      warnings.push({
        code: "MISSING_EQUIPMENT_NAME",
        message: `${result.items_without_name.length} synced item(s) have no readable equipment_name saved; raw object_id will be used as fallback until names are synced.`,
        object_ids: result.items_without_name,
      });
    }

    if (validation.duplicate_ids.length > 0) {
      warnings.push({
        code: "DUPLICATE_IDS_IN_PAYLOAD",
        message: `${validation.duplicate_ids.length} duplicate object_id(s) appeared multiple times in the payload and were deduplicated by last entry.`,
        object_ids: validation.duplicate_ids,
      });
    }

    return NextResponse.json({
      success: true,
      source: auth.source,
      duplicate_ids_in_payload: validation.duplicate_ids,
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
