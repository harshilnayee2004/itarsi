"use client";

import { Boxes, Clock } from "lucide-react";
import {
  type DisplaySubmoduleActivityRow,
  formatObjectsVisitedLabel,
  formatTimeSpentLabel,
  getDisplayObjectVisits,
  getEquipmentLabel,
  resolveVisitedObjectLabel,
} from "@/lib/equipmentName";
import type { Attempt } from "@/types";

export {
  formatObjectsVisitedLabel,
  formatTimeSpentLabel,
  getDisplayObjectVisits,
  getEquipmentLabel,
  resolveVisitedObjectLabel,
  type DisplaySubmoduleActivityRow,
};

const CATALOG_NOT_SYNCED_TOOLTIP =
  "Names shown are auto-generated. Upload the Unity catalog in Equipment Catalog for official names.";

export default function ObjectVisitsSummary({
  attempt,
  loadingTelemetry = false,
}: {
  attempt: Attempt;
  loadingTelemetry?: boolean;
}) {
  const entries = getDisplayObjectVisits(attempt);

  return (
    <div className="p-3.5 rounded-xl bg-white/75 backdrop-blur-md border border-[#e2ece5]/80 shadow-xs space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Boxes size={14} className="text-[#2e7d5b]" />
          <span>Module Object Exploration & Time Tracking</span>
        </div>
        <div className="flex items-center gap-2">
          {loadingTelemetry && (
            <span className="text-[10px] font-mono text-slate-400">
              Syncing...
            </span>
          )}
          <span className="text-[11px] font-mono text-slate-500">
            {entries.length} {entries.length === 1 ? "submodule" : "submodules"}
          </span>
        </div>
      </div>

      <div className="space-y-2">
        {entries.map((entry, idx) => {
          const items =
            entry.visited_objects && entry.visited_objects.length > 0
              ? entry.visited_objects
              : entry.visited_object_ids.map((id) => ({
                  object_id: id,
                  equipment_name: null,
                  display_name: id,
                  submodule_id: entry.submodule_id ?? null,
                  visited_at: "",
                }));

          const isCatalogMissing = typeof entry.total_objects !== "number";

          return (
            <div
              key={`${entry.module_id}::${entry.submodule_id || idx}`}
              className="p-2.5 rounded-lg bg-slate-50/80 border border-slate-200/80 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  {entry.display_title}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    title={
                      isCatalogMissing ? CATALOG_NOT_SYNCED_TOOLTIP : undefined
                    }
                    className={`px-2 py-0.5 rounded bg-[#ecfdf5] text-[#246648] border border-[#a7f3d0] text-[11px] font-mono font-semibold ${
                      isCatalogMissing ? "cursor-help" : ""
                    }`}
                  >
                    {formatObjectsVisitedLabel(entry)}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-mono font-medium">
                    <Clock size={11} className="text-slate-500" />
                    {formatTimeSpentLabel(entry.total_duration_seconds)}
                  </span>
                </div>
              </div>

              {items.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {items.map((item) => {
                    const { label, isFallback } =
                      resolveVisitedObjectLabel(item);
                    return (
                      <span
                        key={item.object_id}
                        title={item.object_id}
                        className={`inline-flex items-center px-2.5 py-0.5 rounded border text-xs font-sans ${
                          isFallback
                            ? "bg-white border-slate-200 text-slate-700 font-normal"
                            : "bg-white border-emerald-200 text-slate-800 font-medium"
                        }`}
                      >
                        <span
                          className={
                            isFallback
                              ? "italic underline decoration-dotted decoration-slate-400 underline-offset-2"
                              : ""
                          }
                        >
                          {label}
                        </span>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">
                  No objects recorded for this submodule.
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
