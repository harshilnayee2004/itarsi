"use client";

import React from "react";
import { Boxes } from "lucide-react";
import { getModuleTotalObjects, MODULE_ID_TO_NAME } from "@/lib/constants";
import type { Attempt, ModuleObjectVisitSummary } from "@/types";

export function getDisplayObjectVisits(
  attempt: Attempt,
): ModuleObjectVisitSummary[] {
  if (attempt.object_visits && attempt.object_visits.length > 0) {
    return attempt.object_visits;
  }
  const modId = Number(attempt.module_id) || 1;
  return [
    {
      module_id: modId,
      module_name:
        attempt.module_name ||
        MODULE_ID_TO_NAME[modId] ||
        `Module ${modId}`,
      visited_count: 0,
      total_objects: getModuleTotalObjects(modId),
      visited_object_ids: [],
    },
  ];
}

export function formatObjectsVisitedLabel(
  entry: Pick<ModuleObjectVisitSummary, "visited_count" | "total_objects">,
): string {
  const totalDisplay =
    typeof entry.total_objects === "number" ? entry.total_objects : "—";
  return `Objects visited: ${entry.visited_count} / ${totalDisplay}`;
}

export default function ObjectVisitsSummary({
  attempt,
}: {
  attempt: Attempt;
}) {
  const entries = getDisplayObjectVisits(attempt);

  return (
    <div className="p-3.5 rounded-xl bg-white/75 backdrop-blur-md border border-[#e2ece5]/80 shadow-xs space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Boxes size={14} className="text-[#2e7d5b]" />
          <span>Module Object Exploration</span>
        </div>
        <span className="text-[11px] font-mono text-slate-500">
          {entries.length} {entries.length === 1 ? "module" : "modules"}
        </span>
      </div>

      <div className="space-y-2">
        {entries.map((entry) => (
          <div
            key={entry.module_id}
            className="p-2.5 rounded-lg bg-[#f8faf9] border border-[#e2ece5] space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-slate-800">
                {entry.module_name}
              </span>
              <span className="px-2 py-0.5 rounded bg-[#ecfdf5] text-[#246648] border border-[#a7f3d0] text-[11px] font-mono font-semibold">
                {formatObjectsVisitedLabel(entry)}
              </span>
            </div>

            {entry.visited_object_ids.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {entry.visited_object_ids.map((objId) => (
                  <span
                    key={objId}
                    className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-600"
                  >
                    {objId}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
