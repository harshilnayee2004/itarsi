"use client";

import React from "react";
import { Boxes, Clock } from "lucide-react";
import {
  getDefaultSubmoduleForModule,
  getModuleTotalObjects,
  getSubmoduleDisplayName,
  MAIN_MODULE_NAMES,
  MODULE_ID_TO_NAME,
  normalizeSubmoduleId,
} from "@/lib/constants";
import type {
  Attempt,
  ModuleObjectVisitSummary,
  ModuleSessionSummary,
  VisitedObjectItem,
} from "@/types";

export interface DisplaySubmoduleActivityRow extends ModuleObjectVisitSummary {
  display_title: string;
  entry_count: number;
  total_duration_seconds: number | null;
}

export function formatTimeSpentLabel(
  durationSeconds?: number | null,
): string {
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
  const totalDisplay =
    typeof entry.total_objects === "number"
      ? entry.total_objects
      : "Catalog not synced";
  return `Objects visited: ${entry.visited_count} / ${totalDisplay}`;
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
    submoduleName || (submoduleId ? getSubmoduleDisplayName(submoduleId) : null);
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
      entry.submodule_id ?? getDefaultSubmoduleForModule(entry.module_id) ?? null;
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

    const visitedObjects: VisitedObjectItem[] =
      entry.visited_objects && entry.visited_objects.length > 0
        ? entry.visited_objects
        : entry.visited_object_ids.map((id) => ({
            object_id: id,
            equipment_name: null,
            display_name: id,
            submodule_id: resolvedSub,
            visited_at: "",
          }));

    rows.push({
      ...entry,
      submodule_id: resolvedSub,
      submodule_name: subDisplay,
      visited_objects: visitedObjects,
      display_title: formatSubmoduleTitle(
        entry.module_id,
        entry.module_name,
        resolvedSub,
        subDisplay,
      ),
      entry_count: matchedSession?.entry_count ?? 0,
      total_duration_seconds: matchedSession?.total_duration_seconds ?? null,
    });
  }

  for (const s of sessions) {
    const modId = s.module_id ?? 0;
    const key = buildRowKey(modId, s.sub_module);
    if (usedSessionKeys.has(key)) continue;

    const subId = normalizeSubmoduleId(s.sub_module, modId) ?? s.sub_module;
    const subDisplay = getSubmoduleDisplayName(subId) || s.sub_module;
    const modName =
      (modId ? MODULE_ID_TO_NAME[modId] : null) || s.main_module;

    rows.push({
      module_id: modId,
      module_name: modName,
      submodule_id: subId,
      submodule_name: subDisplay,
      visited_count: 0,
      total_objects: null,
      visited_object_ids: [],
      visited_objects: [],
      display_title: formatSubmoduleTitle(modId, modName, subId, subDisplay),
      entry_count: s.entry_count,
      total_duration_seconds: s.total_duration_seconds,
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

  return [
    {
      module_id: fallbackModId,
      module_name: fallbackModName,
      submodule_id: fallbackSub,
      submodule_name: fallbackSubName,
      visited_count: 0,
      total_objects: getModuleTotalObjects(fallbackModId),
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
    },
  ];
}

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
                  <span className="px-2 py-0.5 rounded bg-[#ecfdf5] text-[#246648] border border-[#a7f3d0] text-[11px] font-mono font-semibold">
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
                    const label =
                      item.equipment_name || item.display_name || item.object_id;
                    const hasReadableName = Boolean(
                      item.equipment_name &&
                        item.equipment_name.trim() !== "" &&
                        item.equipment_name.trim() !== item.object_id.trim(),
                    );
                    return (
                      <span
                        key={item.object_id}
                        title={item.object_id}
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] ${
                          hasReadableName
                            ? "bg-white border-emerald-200 text-slate-800 font-medium"
                            : "bg-white border-slate-200 text-slate-600 font-mono text-[10px]"
                        }`}
                      >
                        <span>{label}</span>
                        {hasReadableName && (
                          <span className="text-[10px] font-mono text-slate-400">
                            ({item.object_id})
                          </span>
                        )}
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
