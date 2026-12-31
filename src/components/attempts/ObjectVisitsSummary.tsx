"use client";

import { Boxes, Clock } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type DisplaySubmoduleActivityRow,
  formatObjectsVisitedLabel,
  formatTimeSpentLabel,
  getDisplayObjectVisits,
  getEquipmentLabel,
  resolveVisitedObjectLabel,
} from "@/lib/equipmentName";
import type { Attempt, VisitedObjectItem } from "@/types";

export {
  formatObjectsVisitedLabel,
  formatTimeSpentLabel,
  getDisplayObjectVisits,
  getEquipmentLabel,
  resolveVisitedObjectLabel,
  type DisplaySubmoduleActivityRow,
};

const EXPECTED_TOTAL_TOOLTIP = "Expected submodule object count.";
const LARGE_CHIP_LIST_THRESHOLD = 30;

function SubmoduleChipsArea({ items }: { items: VisitedObjectItem[] }) {
  const isScrollable = items.length > LARGE_CHIP_LIST_THRESHOLD;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [showBottomFade, setShowBottomFade] = useState(isScrollable);

  const updateScrollFade = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !isScrollable) {
      setShowBottomFade(false);
      return;
    }
    const moreBelow =
      el.scrollHeight > el.clientHeight + 2 &&
      el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    setShowBottomFade(moreBelow);
  }, [isScrollable]);

  useEffect(() => {
    updateScrollFade();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      updateScrollFade();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [updateScrollFade]);

  const chipNodes = items.map((item) => {
    const { label, isFallback } = resolveVisitedObjectLabel(item);
    return (
      <span
        key={item.object_id}
        title={item.object_id}
        className={`inline-flex items-center max-w-full whitespace-normal break-words text-left leading-snug px-2.5 py-1 rounded border text-xs font-sans ${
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
  });

  if (!isScrollable) {
    return <div className="flex flex-wrap gap-1.5 pt-0.5">{chipNodes}</div>;
  }

  return (
    <div className="relative pt-0.5">
      <div
        ref={scrollRef}
        onScroll={updateScrollFade}
        data-testid="submodule-chips-scrollbox"
        className="subtle-scrollbar max-h-[220px] overflow-y-auto pr-1 pb-2 flex flex-wrap content-start gap-1.5"
      >
        {chipNodes}
      </div>
      {showBottomFade && (
        <div
          aria-hidden="true"
          data-testid="submodule-chips-fade"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-7 rounded-b bg-gradient-to-t from-slate-50/95 via-slate-50/65 to-transparent"
        />
      )}
    </div>
  );
}

export default function ObjectVisitsSummary({
  attempt,
  loadingTelemetry = false,
}: {
  attempt: Attempt;
  loadingTelemetry?: boolean;
}) {
  const entries = getDisplayObjectVisits(attempt);

  useEffect(() => {
    for (const entry of entries) {
      if (entry.exceeds_expected_total) {
        console.warn(
          `[ObjectVisitsSummary] Visited object count (${entry.visited_count}) exceeds total (${entry.total_objects}) for ${entry.submodule_id || entry.module_name}`,
        );
      }
    }
  }, [entries]);

  return (
    <div className="p-3.5 rounded-xl bg-white/75 backdrop-blur-md border border-[#e2ece5]/80 shadow-xs space-y-2.5">
      <div className="flex items-center justify-between gap-2">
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
          const items = entry.visited_objects;
          const badgeTitle = entry.exceeds_expected_total
            ? `Visited count (${entry.visited_count}) exceeds expected total (${entry.total_objects}).`
            : entry.is_expected_total
              ? EXPECTED_TOTAL_TOOLTIP
              : undefined;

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
                    title={badgeTitle}
                    className={`px-2 py-0.5 rounded border text-[11px] font-mono font-semibold ${
                      entry.exceeds_expected_total
                        ? "bg-amber-50 text-amber-800 border-amber-300"
                        : "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                    } ${badgeTitle ? "cursor-help" : ""}`}
                  >
                    {formatObjectsVisitedLabel(entry)}
                    {entry.is_expected_total && (
                      <span className="ml-1 font-sans font-normal opacity-75 text-[10px]">
                        (expected)
                      </span>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-mono font-medium">
                    <Clock size={11} className="text-slate-500" />
                    {formatTimeSpentLabel(entry.total_duration_seconds)}
                  </span>
                </div>
              </div>

              {entry.percentage !== null && (
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        entry.exceeds_expected_total
                          ? "bg-amber-500"
                          : "bg-[#2e7d5b]"
                      }`}
                      style={{ width: `${entry.percentage}%` }}
                    />
                  </div>
                  <span
                    className={`text-[10px] font-mono font-semibold tabular-nums ${
                      entry.exceeds_expected_total
                        ? "text-amber-700"
                        : "text-slate-500"
                    }`}
                  >
                    {entry.percentage}%
                  </span>
                </div>
              )}

              {items.length > 0 ? (
                <SubmoduleChipsArea items={items} />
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
