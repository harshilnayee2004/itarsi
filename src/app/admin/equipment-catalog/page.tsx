"use client";

import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Clock,
  FileJson,
  RefreshCw,
  Search,
  ShieldAlert,
  Upload,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import type React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import {
  normalizeAndValidateCatalogItems,
  parseCatalogExportText,
} from "@/lib/catalogImport";
import { CANONICAL_SUBMODULES, MODULE_ID_TO_NAME } from "@/lib/constants";
import { ENABLE_EQUIPMENT_CATALOG_PAGE } from "@/lib/features";
import { useAppStore } from "@/lib/store";
import type {
  EquipmentCatalogItem,
  EquipmentCatalogSyncLog,
  SubmoduleCatalogTotal,
} from "@/types";

interface SyncResponseBanner {
  catalog_version: string;
  source: string;
  upserted_count: number;
  created_count: number;
  updated_count: number;
  unchanged_count: number;
  marked_ineligible_count: number;
  items_without_name: string[];
  duplicate_ids_in_payload?: string[];
  sync_log?: EquipmentCatalogSyncLog;
}

function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return "Never";
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
  } catch {
    return dateStr;
  }
}

export default function AdminEquipmentCatalogPage() {
  const router = useRouter();
  const { currentUser, loading: authLoading } = useAppStore();

  const [items, setItems] = useState<EquipmentCatalogItem[]>([]);
  const [totalsBySubmodule, setTotalsBySubmodule] = useState<
    SubmoduleCatalogTotal[]
  >([]);
  const [catalogVersion, setCatalogVersion] = useState<string | null>(null);
  const [latestSync, setLatestSync] = useState<EquipmentCatalogSyncLog | null>(
    null,
  );
  const [syncLogs, setSyncLogs] = useState<EquipmentCatalogSyncLog[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Import / Upload state
  const [rawInput, setRawInput] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [versionInput, setVersionInput] = useState("");
  const [replaceMissingAsIneligible, setReplaceMissingAsIneligible] =
    useState(true);
  const [isCompleteSync, setIsCompleteSync] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncResponseBanner | null>(null);
  const [syncError, setSyncError] = useState<{
    message: string;
    details?: Array<{
      index: number;
      object_id?: string;
      submodule_id?: string;
      error: string;
    }>;
  } | null>(null);

  // Stored items filter
  const [searchQuery, setSearchQuery] = useState("");
  const [submoduleFilter, setSubmoduleFilter] = useState("all");

  const isAdmin = currentUser?.role === "admin";

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setFetchError(null);
    try {
      const res = await fetch("/api/equipment-catalog", {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setFetchError(
          errData.error || `Failed to load catalog (${res.status})`,
        );
        return;
      }
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      setTotalsBySubmodule(
        Array.isArray(data.totals_by_submodule) ? data.totals_by_submodule : [],
      );
      setCatalogVersion(data.catalog_version ?? null);
      setLatestSync(data.latest_sync ?? null);
      setSyncLogs(Array.isArray(data.sync_logs) ? data.sync_logs : []);
    } catch {
      setFetchError("Network error while loading equipment catalog.");
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    if (!ENABLE_EQUIPMENT_CATALOG_PAGE) {
      router.replace("/admin/attempts");
      return;
    }
    if (isAdmin) {
      loadCatalog();
    } else if (!authLoading) {
      setLoadingCatalog(false);
    }
  }, [isAdmin, authLoading, loadCatalog, router]);

  const parsedPreview = useMemo(() => {
    if (!rawInput.trim()) return null;
    const parsed = parseCatalogExportText(
      rawInput,
      uploadedFileName ?? undefined,
    );
    if (parsed.parse_error) {
      return { parse_error: parsed.parse_error, summary: null };
    }
    const summary = normalizeAndValidateCatalogItems(parsed.raw_items);
    return {
      parse_error: null,
      parsed,
      summary,
    };
  }, [rawInput, uploadedFileName]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSyncResult(null);
    setSyncError(null);
    try {
      const text = await file.text();
      setUploadedFileName(file.name);
      setRawInput(text);
      const parsed = parseCatalogExportText(text, file.name);
      if (parsed.catalog_version && !versionInput.trim()) {
        setVersionInput(parsed.catalog_version);
      }
      if (typeof parsed.replace_missing_as_ineligible === "boolean") {
        setReplaceMissingAsIneligible(parsed.replace_missing_as_ineligible);
      }
      if (typeof parsed.is_complete_sync === "boolean") {
        setIsCompleteSync(parsed.is_complete_sync);
      }
    } catch {
      setSyncError({ message: "Failed to read selected file." });
    }
    e.target.value = "";
  };

  const handleSyncCatalog = async () => {
    if (!parsedPreview?.summary || !parsedPreview.summary.valid) return;
    setSyncing(true);
    setSyncError(null);
    setSyncResult(null);

    try {
      const effectiveVersion =
        versionInput.trim() ||
        parsedPreview.parsed?.catalog_version ||
        `admin-ui-${new Date().toISOString().slice(0, 19)}`;

      const res = await fetch("/api/equipment-catalog/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          catalog_version: effectiveVersion,
          replace_missing_as_ineligible: replaceMissingAsIneligible,
          is_complete_sync: isCompleteSync,
          items: parsedPreview.summary.deduped_items,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSyncError({
          message: data.error || `Catalog sync failed (${res.status})`,
          details: Array.isArray(data.errors) ? data.errors : undefined,
        });
        return;
      }

      setSyncResult({
        catalog_version: data.catalog_version,
        source: data.source || "admin_ui",
        upserted_count: data.upserted_count ?? 0,
        created_count: data.created_count ?? 0,
        updated_count: data.updated_count ?? 0,
        unchanged_count: data.unchanged_count ?? 0,
        marked_ineligible_count: data.marked_ineligible_count ?? 0,
        items_without_name: Array.isArray(data.items_without_name)
          ? data.items_without_name
          : [],
        duplicate_ids_in_payload: Array.isArray(data.duplicate_ids_in_payload)
          ? data.duplicate_ids_in_payload
          : [],
        sync_log: data.sync_log,
      });

      await loadCatalog();
    } catch {
      setSyncError({ message: "Network error while syncing catalog." });
    } finally {
      setSyncing(false);
    }
  };

  const submoduleRows = useMemo(() => {
    const map = new Map<string, SubmoduleCatalogTotal>();
    for (const row of totalsBySubmodule) {
      map.set(`${row.module_id}::${row.submodule_id}`, row);
    }
    return CANONICAL_SUBMODULES.map((def) => {
      const existing = map.get(`${def.module_id}::${def.submodule_id}`);
      return {
        module_id: def.module_id,
        main_module: def.main_module,
        submodule_id: def.submodule_id,
        display_name: def.display_name,
        eligible_count: existing?.eligible_count ?? 0,
        total_count: existing?.total_count ?? 0,
        is_synced: Boolean(existing?.is_synced),
      };
    });
  }, [totalsBySubmodule]);

  const filteredStoredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (submoduleFilter !== "all" && item.submodule_id !== submoduleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.object_id.toLowerCase().includes(q) ||
        (item.equipment_name || "").toLowerCase().includes(q) ||
        item.submodule_id.toLowerCase().includes(q) ||
        item.main_module.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, submoduleFilter]);

  const totalEligibleInDb = useMemo(
    () => items.filter((i) => i.is_eligible).length,
    [items],
  );

  if (!ENABLE_EQUIPMENT_CATALOG_PAGE) {
    return null;
  }

  if (authLoading) {
    return (
      <AdminLayout>
        <div className="glass-card p-8 text-center text-xs text-slate-500">
          Verifying administrator session...
        </div>
      </AdminLayout>
    );
  }

  if (!isAdmin) {
    return (
      <AdminLayout>
        <div className="glass-card p-8 max-w-lg mx-auto text-center space-y-2 border border-rose-200 bg-rose-50/70">
          <ShieldAlert size={28} className="text-rose-600 mx-auto" />
          <h2 className="text-sm font-bold text-slate-900">
            Administrator Access Required
          </h2>
          <p className="text-xs text-slate-600">
            Only administrators can upload, preview, and sync the VR equipment
            catalog. Crew users have read-only catalog access.
          </p>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Equipment Catalog
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload Unity&apos;s exported equipment catalog (JSON or CSV),
              preview submodule counts and validation checks, and sync safely as
              admin.
            </p>
          </div>
          <button
            type="button"
            onClick={loadCatalog}
            disabled={loadingCatalog}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#ecfdf5] text-slate-700 hover:text-[#246648] border border-[#e2ece5] text-xs font-medium transition-colors shadow-2xs self-start"
          >
            <RefreshCw
              size={13}
              className={loadingCatalog ? "animate-spin" : ""}
            />
            <span>Refresh Catalog</span>
          </button>
        </div>

        {/* Status Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="glass-card p-4 space-y-1">
            <span className="text-[11px] font-medium text-slate-500">
              Current Catalog Version
            </span>
            <p className="text-sm font-bold font-mono text-slate-900 truncate">
              {catalogVersion || "Seed Only (Not Synced)"}
            </p>
            <p className="text-[11px] text-slate-500">
              Source: {latestSync?.source || "seed"}
            </p>
          </div>

          <div className="glass-card p-4 space-y-1">
            <span className="text-[11px] font-medium text-slate-500">
              Last Sync Time
            </span>
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <Clock size={13} className="text-[#2e7d5b] shrink-0" />
              <span>{formatDateTime(latestSync?.synced_at)}</span>
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              By: {latestSync?.synced_by || "—"}
            </p>
          </div>

          <div className="glass-card p-4 space-y-1">
            <span className="text-[11px] font-medium text-slate-500">
              Eligible / Stored Items
            </span>
            <p className="text-sm font-bold font-mono text-[#246648]">
              {totalEligibleInDb} / {items.length}
            </p>
            <p className="text-[11px] text-slate-500">
              Derived dynamically from DB rows
            </p>
          </div>

          <div className="glass-card p-4 space-y-1">
            <span className="text-[11px] font-medium text-slate-500">
              Synced Submodules
            </span>
            <p className="text-sm font-bold font-mono text-slate-900">
              {submoduleRows.filter((r) => r.is_synced).length} /{" "}
              {submoduleRows.length}
            </p>
            <p className="text-[11px] text-slate-500">
              Unsynced submodules stay &quot;Catalog not synced&quot;
            </p>
          </div>
        </div>

        {fetchError && (
          <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700 flex items-center gap-2">
            <XCircle size={15} className="shrink-0" />
            <span>{fetchError}</span>
          </div>
        )}

        {/* Upload / Paste & Preview Section */}
        <div className="glass-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#e2ece5]">
            <div className="flex items-center gap-2">
              <FileJson size={16} className="text-[#2e7d5b]" />
              <h2 className="text-sm font-bold text-slate-900">
                Upload or Paste Unity Catalog Export
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#246648] border border-[#a7f3d0] text-xs font-semibold cursor-pointer transition-colors">
                <Upload size={13} />
                <span>Choose JSON / CSV File</span>
                <input
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {rawInput && (
                <button
                  type="button"
                  onClick={() => {
                    setRawInput("");
                    setUploadedFileName(null);
                    setSyncResult(null);
                    setSyncError(null);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs text-slate-600"
                >
                  Clear Input
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="catalog-version-input"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Catalog Version (optional)
              </label>
              <input
                id="catalog-version-input"
                type="text"
                value={versionInput}
                onChange={(e) => setVersionInput(e.target.value)}
                placeholder="e.g. wap7-unity-v1.0.0"
                className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-[#2e7d5b]"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={replaceMissingAsIneligible}
                  onChange={(e) =>
                    setReplaceMissingAsIneligible(e.target.checked)
                  }
                  className="rounded border-slate-300 text-[#2e7d5b]"
                />
                <span>Mark omitted items in synced submodules ineligible</span>
              </label>
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isCompleteSync}
                  onChange={(e) => setIsCompleteSync(e.target.checked)}
                  className="rounded border-slate-300 text-[#2e7d5b]"
                />
                <span>Mark submodules as completely synced</span>
              </label>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="catalog-json-textarea"
                className="text-[11px] font-semibold text-slate-600"
              >
                {uploadedFileName
                  ? `Loaded file: ${uploadedFileName}`
                  : "Paste Unity JSON or CSV content"}
              </label>
              <span className="text-[11px] text-slate-400">
                Supports object_id/equipment_id, equipment_name/display_name,
                submodule_id/sub_module_id, module_name/main_module,
                sub_module_name
              </span>
            </div>
            <textarea
              id="catalog-json-textarea"
              rows={6}
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                setUploadedFileName(null);
                setSyncResult(null);
                setSyncError(null);
              }}
              placeholder='{"catalog_version": "wap7-v1", "items": [{"equipment_id": "WAP7_INT_ENV_FAN_LEFT", "display_name": "Loco Pilot Crew Fan", "sub_module_id": "Interior", "is_eligible": true}]}'
              className="w-full p-3 rounded-xl bg-white border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:border-[#2e7d5b]"
            />
          </div>

          {/* Preview Before Saving */}
          {parsedPreview && (
            <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Pre-Sync Preview
                </h3>
                {parsedPreview.summary && (
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                      parsedPreview.summary.valid
                        ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                        : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}
                  >
                    {parsedPreview.summary.valid
                      ? "Ready to Sync"
                      : "Validation Issues Found"}
                  </span>
                )}
              </div>

              {parsedPreview.parse_error ? (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {parsedPreview.parse_error}
                </div>
              ) : (
                parsedPreview.summary && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">
                          Total Rows
                        </span>
                        <strong className="font-mono text-slate-900">
                          {parsedPreview.summary.total_rows}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">
                          Unique Valid Items
                        </span>
                        <strong className="font-mono text-[#246648]">
                          {parsedPreview.summary.deduped_items.length}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">
                          Missing Name
                        </span>
                        <strong
                          className={`font-mono ${
                            parsedPreview.summary.missing_name_ids.length > 0
                              ? "text-amber-600"
                              : "text-slate-800"
                          }`}
                        >
                          {parsedPreview.summary.missing_name_ids.length}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">
                          Duplicate IDs
                        </span>
                        <strong
                          className={`font-mono ${
                            parsedPreview.summary.duplicate_ids.length > 0
                              ? "text-amber-600"
                              : "text-slate-800"
                          }`}
                        >
                          {parsedPreview.summary.duplicate_ids.length}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">
                          Submodule Errors
                        </span>
                        <strong
                          className={`font-mono ${
                            parsedPreview.summary.errors.length > 0
                              ? "text-rose-600"
                              : "text-[#246648]"
                          }`}
                        >
                          {parsedPreview.summary.errors.length}
                        </strong>
                      </div>
                    </div>

                    {/* Per-module & Per-submodule breakdown */}
                    {parsedPreview.summary.by_submodule.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-1.5">
                          <span className="text-[11px] font-semibold text-slate-700 block">
                            Per-Module Counts (Eligible / Total)
                          </span>
                          <div className="space-y-1">
                            {parsedPreview.summary.by_module.map((m) => (
                              <div
                                key={m.module_id}
                                className="flex items-center justify-between text-xs"
                              >
                                <span className="text-slate-700">
                                  {m.module_id}. {m.main_module}
                                </span>
                                <span className="font-mono font-semibold text-slate-900">
                                  {m.eligible} / {m.total}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-1.5">
                          <span className="text-[11px] font-semibold text-slate-700 block">
                            Per-Submodule Counts (Eligible / Total)
                          </span>
                          <div className="space-y-1">
                            {parsedPreview.summary.by_submodule.map((s) => (
                              <div
                                key={s.submodule_id}
                                className="flex items-center justify-between text-xs"
                              >
                                <span className="text-slate-700 font-mono">
                                  {s.submodule_id}
                                </span>
                                <span className="font-mono font-semibold text-[#246648]">
                                  {s.eligible} / {s.total}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Warnings / Errors */}
                    {parsedPreview.summary.duplicate_ids.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                        <div>
                          <strong>Duplicate IDs detected:</strong>{" "}
                          <span className="font-mono">
                            {parsedPreview.summary.duplicate_ids
                              .slice(0, 10)
                              .join(", ")}
                            {parsedPreview.summary.duplicate_ids.length > 10
                              ? ` (+${parsedPreview.summary.duplicate_ids.length - 10} more)`
                              : ""}
                          </span>
                        </div>
                      </div>
                    )}

                    {parsedPreview.summary.missing_name_ids.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                        <div>
                          <strong>
                            {parsedPreview.summary.missing_name_ids.length}{" "}
                            item(s) missing a readable name:
                          </strong>{" "}
                          <span className="font-mono">
                            {parsedPreview.summary.missing_name_ids
                              .slice(0, 10)
                              .join(", ")}
                            {parsedPreview.summary.missing_name_ids.length > 10
                              ? ` (+${parsedPreview.summary.missing_name_ids.length - 10} more)`
                              : ""}
                          </span>{" "}
                          (existing verified names in DB will be preserved; new
                          unnamed IDs fall back to raw ID until named).
                        </div>
                      </div>
                    )}

                    {parsedPreview.summary.errors.length > 0 && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                        <strong className="block">
                          Unknown or conflicting submodules (must fix before
                          syncing):
                        </strong>
                        <ul className="list-disc pl-5 space-y-0.5 font-mono text-[11px]">
                          {parsedPreview.summary.errors
                            .slice(0, 15)
                            .map((e) => (
                              <li key={`${e.index}-${e.object_id || "row"}`}>
                                Row {e.index + 1}
                                {e.object_id ? ` (${e.object_id})` : ""}:{" "}
                                {e.error}
                              </li>
                            ))}
                        </ul>
                      </div>
                    )}
                  </>
                )
              )}
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Logged in as admin:{" "}
              <strong className="font-mono text-slate-700">
                {currentUser?.email}
              </strong>
            </span>
            <button
              type="button"
              onClick={handleSyncCatalog}
              disabled={syncing || !parsedPreview?.summary?.valid}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2e7d5b] hover:bg-[#246648] text-white text-xs font-semibold shadow-xs disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Boxes size={14} />
              <span>{syncing ? "Syncing Catalog..." : "Sync catalog"}</span>
            </button>
          </div>

          {/* Sync Response Banner */}
          {syncError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold">
                <XCircle size={15} />
                <span>{syncError.message}</span>
              </div>
              {syncError.details && syncError.details.length > 0 && (
                <ul className="list-disc pl-5 font-mono text-[11px] space-y-0.5">
                  {syncError.details.slice(0, 15).map((d) => (
                    <li key={`${d.index}-${d.object_id || "err"}`}>
                      {d.object_id || `Row ${d.index + 1}`}: {d.error}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {syncResult && (
            <div className="p-4 rounded-xl bg-[#ecfdf5] border border-[#a7f3d0] text-xs text-[#1f513b] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  <CheckCircle2 size={16} className="text-[#2e7d5b]" />
                  <span>
                    Catalog synced cleanly ({syncResult.catalog_version})
                  </span>
                </div>
                <span className="font-mono text-[11px]">
                  {formatDateTime(syncResult.sync_log?.synced_at)} · Source:{" "}
                  {syncResult.source}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono">
                <div className="px-2.5 py-1.5 rounded bg-white/80 border border-[#a7f3d0]">
                  Created: <strong>{syncResult.created_count}</strong>
                </div>
                <div className="px-2.5 py-1.5 rounded bg-white/80 border border-[#a7f3d0]">
                  Updated: <strong>{syncResult.updated_count}</strong>
                </div>
                <div className="px-2.5 py-1.5 rounded bg-white/80 border border-[#a7f3d0]">
                  Unchanged: <strong>{syncResult.unchanged_count}</strong>
                </div>
                <div className="px-2.5 py-1.5 rounded bg-white/80 border border-[#a7f3d0]">
                  Marked Ineligible:{" "}
                  <strong>{syncResult.marked_ineligible_count}</strong>
                </div>
              </div>
              {syncResult.items_without_name.length > 0 && (
                <div className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                  Warning: {syncResult.items_without_name.length} synced item(s)
                  still have no readable name (fallback to technical ID):{" "}
                  <span className="font-mono">
                    {syncResult.items_without_name.slice(0, 10).join(", ")}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Per-Submodule Catalog Totals */}
        <div className="glass-card overflow-hidden">
          <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Per-Submodule Catalog Totals
            </h3>
            <span className="text-xs text-slate-500 font-mono">
              {submoduleRows.length} submodules
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Module</th>
                  <th>Submodule ID</th>
                  <th>Submodule Name</th>
                  <th>Sync Status</th>
                  <th>Eligible Objects</th>
                  <th>Total Stored</th>
                </tr>
              </thead>
              <tbody>
                {submoduleRows.map((row) => (
                  <tr key={row.submodule_id}>
                    <td className="text-xs font-medium text-slate-800">
                      {row.module_id}. {row.main_module}
                    </td>
                    <td className="text-xs font-mono text-slate-700">
                      {row.submodule_id}
                    </td>
                    <td className="text-xs text-slate-700">
                      {row.display_name}
                    </td>
                    <td>
                      {row.is_synced ? (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-mono font-semibold bg-[#ecfdf5] text-[#246648] border border-[#a7f3d0]">
                          Synced
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 text-slate-600 border border-slate-200">
                          Not Synced
                        </span>
                      )}
                    </td>
                    <td className="text-xs font-mono font-bold text-[#246648]">
                      {row.is_synced ? row.eligible_count : "—"}
                    </td>
                    <td className="text-xs font-mono text-slate-600">
                      {row.total_count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Sync History */}
        {syncLogs.length > 0 && (
          <div className="glass-card overflow-hidden">
            <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Recent Sync History
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                Latest {syncLogs.length} syncs
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Source</th>
                    <th>Synced By</th>
                    <th>Created / Updated / Unchanged / Ineligible</th>
                    <th>Eligible / Total</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {syncLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="text-xs font-mono text-slate-800">
                        {log.catalog_version}
                      </td>
                      <td>
                        <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-100 border border-slate-200 text-slate-700">
                          {log.source || "admin_ui"}
                        </span>
                      </td>
                      <td className="text-xs text-slate-700">
                        {log.synced_by || "—"}
                      </td>
                      <td className="text-xs font-mono text-slate-600">
                        {log.created_count ?? 0} / {log.updated_count ?? 0} /{" "}
                        {log.unchanged_count ?? 0} /{" "}
                        {log.marked_ineligible_count ?? 0}
                      </td>
                      <td className="text-xs font-mono font-semibold text-[#246648]">
                        {log.eligible_items} / {log.total_items}
                      </td>
                      <td className="text-xs text-slate-500">
                        {formatDateTime(log.synced_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Stored Equipment Items Browser */}
        <div className="glass-card overflow-hidden">
          <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Stored Equipment Catalog ({filteredStoredItems.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search object_id or name..."
                  className="pl-7 pr-3 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-[#2e7d5b]"
                />
              </div>
              <select
                value={submoduleFilter}
                onChange={(e) => setSubmoduleFilter(e.target.value)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 focus:outline-none focus:border-[#2e7d5b]"
              >
                <option value="all">All Submodules</option>
                {CANONICAL_SUBMODULES.map((s) => (
                  <option key={s.submodule_id} value={s.submodule_id}>
                    {MODULE_ID_TO_NAME[s.module_id]} — {s.display_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Technical ID (object_id)</th>
                  <th>Display Name</th>
                  <th>Module</th>
                  <th>Submodule</th>
                  <th>Eligible</th>
                </tr>
              </thead>
              <tbody>
                {filteredStoredItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="text-center py-6 text-xs text-slate-400"
                    >
                      No catalog items match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredStoredItems.slice(0, 200).map((item) => (
                    <tr key={item.object_id}>
                      <td className="text-xs font-mono text-slate-700">
                        {item.object_id}
                      </td>
                      <td className="text-xs text-slate-900 font-medium">
                        {item.equipment_name || (
                          <span className="text-amber-600 italic">
                            Missing name
                          </span>
                        )}
                      </td>
                      <td className="text-xs text-slate-600">
                        {item.module_id}. {item.main_module}
                      </td>
                      <td className="text-xs font-mono text-slate-600">
                        {item.submodule_id}
                      </td>
                      <td>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                            item.is_eligible
                              ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                              : "bg-slate-100 text-slate-500 border-slate-200"
                          }`}
                        >
                          {item.is_eligible ? "Yes" : "Ineligible"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
