"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Attempt, ModuleObjectVisitSummary, ModuleSessionSummary } from "@/types";
import { useAppStore } from "@/lib/store";
import AssessmentPerformanceView from "../attempts/AssessmentPerformanceView";
import ObjectVisitsSummary from "../attempts/ObjectVisitsSummary";
import { generateAttemptPdf } from "@/lib/pdfGenerator";
import { X, Download, AlertTriangle, RefreshCw } from "lucide-react";

interface AttemptDetailsModalProps {
  isOpen: boolean;
  attempt: Attempt | null;
  onClose: () => void;
}

export default function AttemptDetailsModal({
  isOpen,
  attempt,
  onClose,
}: AttemptDetailsModalProps) {
  const { currentUser, loading: authLoading } = useAppStore();
  const [liveAttempt, setLiveAttempt] = useState<Attempt | null>(null);
  const [liveObjectVisits, setLiveObjectVisits] = useState<
    ModuleObjectVisitSummary[] | null
  >(null);
  const [liveModuleSessions, setLiveModuleSessions] = useState<
    ModuleSessionSummary[] | null
  >(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const retryLoad = useCallback(() => {
    setRetryToken((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!isOpen || !attempt?.id || authLoading || !currentUser) {
      setLiveAttempt(null);
      setLiveObjectVisits(null);
      setLiveModuleSessions(null);
      setLoadingTelemetry(false);
      setTelemetryError(null);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setLoadingTelemetry(true);
    setTelemetryError(null);

    const needsFullAttempt = !attempt.raw_data;

    Promise.all([
      needsFullAttempt
        ? fetch(`/api/attempts/${attempt.id}`, {
            signal: controller.signal,
            credentials: "include",
            cache: "no-store",
          }).then(async (res) => ({
            ok: res.ok,
            status: res.status,
            data: await res.json().catch(() => null),
          }))
        : Promise.resolve(null),
      fetch(`/api/attempts/object-visits?attempt_id=${attempt.id}`, {
        signal: controller.signal,
        credentials: "include",
        cache: "no-store",
      }).then(async (res) => ({
        ok: res.ok,
        status: res.status,
        data: await res.json().catch(() => null),
      })),
      fetch(`/api/attempts/module-sessions?attempt_id=${attempt.id}`, {
        signal: controller.signal,
        credentials: "include",
        cache: "no-store",
      }).then(async (res) => ({
        ok: res.ok,
        status: res.status,
        data: await res.json().catch(() => null),
      })),
    ])
      .then(([attemptRes, visitsRes, sessionsRes]) => {
        if (!active) return;

        if (attemptRes) {
          if (attemptRes.ok && attemptRes.data) {
            setLiveAttempt(attemptRes.data as Attempt);
          } else if (!attemptRes.ok) {
            setTelemetryError(
              attemptRes.data?.error ||
                `Failed to load full attempt details (HTTP ${attemptRes.status}).`,
            );
          }
        }

        if (visitsRes.ok && visitsRes.data) {
          const subBreakdown = Array.isArray(visitsRes.data.by_submodule)
            ? visitsRes.data.by_submodule
            : Array.isArray(visitsRes.data.by_module)
              ? visitsRes.data.by_module
              : null;
          if (subBreakdown) {
            setLiveObjectVisits(subBreakdown);
          }
        } else if (!visitsRes.ok) {
          setTelemetryError(
            visitsRes.data?.error ||
              `Failed to load object visits (HTTP ${visitsRes.status}).`,
          );
        }

        if (sessionsRes.ok && sessionsRes.data && Array.isArray(sessionsRes.data.modules)) {
          setLiveModuleSessions(sessionsRes.data.modules);
        } else if (!sessionsRes.ok) {
          setTelemetryError(
            (prev) =>
              prev ||
              sessionsRes.data?.error ||
              `Failed to load module sessions (HTTP ${sessionsRes.status}).`,
          );
        }

        setLoadingTelemetry(false);
      })
      .catch((err) => {
        if (!active || err?.name === "AbortError") return;
        setTelemetryError("Network error while loading attempt details.");
        setLoadingTelemetry(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [isOpen, attempt?.id, attempt?.raw_data, authLoading, currentUser, retryToken]);

  if (!isOpen || !attempt) return null;

  const baseAttempt = liveAttempt ?? attempt;
  const hydratedAttempt: Attempt = {
    ...baseAttempt,
    object_visits: liveObjectVisits ?? baseAttempt.object_visits,
    module_sessions: liveModuleSessions ?? baseAttempt.module_sessions,
  };

  const isPassed =
    (hydratedAttempt.assessment_result || hydratedAttempt.result || "").toUpperCase() ===
    "PASS";

  const handleDownloadPdf = () => {
    generateAttemptPdf(hydratedAttempt);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-full max-w-3xl bg-white/85 backdrop-blur-2xl border border-white/80 rounded-2xl shadow-2xl overflow-hidden z-10 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e2ece5]/70 bg-white/60 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              Attempt Evaluation{" "}
              <span className="font-mono text-[#2e7d5b]">#{hydratedAttempt.id}</span>
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider border ${
                isPassed
                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                  : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
            >
              {hydratedAttempt.assessment_result || hydratedAttempt.result}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1 bg-transparent">
          {/* Metadata Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-white/70 backdrop-blur-md border border-[#e2ece5]/80 text-xs shadow-xs">
            <div>
              <span className="text-slate-500 block text-[11px] font-medium">
                Candidate
              </span>
              <strong className="text-slate-900 font-semibold truncate block">
                {hydratedAttempt.user_email}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px] font-medium">
                Module
              </span>
              <strong className="text-slate-800 font-semibold block">
                {hydratedAttempt.module_name}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px] font-medium">
                Status
              </span>
              <span className="inline-flex items-center gap-1.5 mt-0.5">
                {(hydratedAttempt.attempt_status || "").toLowerCase() === "running" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                    Running
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-semibold uppercase tracking-wider bg-[#ecfdf5] text-[#246648] border border-[#a7f3d0]">
                    {hydratedAttempt.attempt_status || "Ended"}
                  </span>
                )}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px] font-medium">
                Timestamp
              </span>
              <span className="text-slate-700">
                {hydratedAttempt.started_at
                  ? new Date(hydratedAttempt.started_at).toLocaleString()
                  : "-"}
              </span>
            </div>
          </div>

          {/* Telemetry Error Banner */}
          {telemetryError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{telemetryError}</span>
              </div>
              <button
                type="button"
                onClick={retryLoad}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 font-semibold shrink-0"
              >
                <RefreshCw size={12} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Per-Module Object Visits */}
          <ObjectVisitsSummary
            attempt={hydratedAttempt}
            loadingTelemetry={loadingTelemetry}
          />

          {/* Assessment Performance View */}
          <AssessmentPerformanceView attempt={hydratedAttempt} />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-[#e2ece5]/70 bg-white/60 backdrop-blur-md shrink-0">
          <button
            onClick={handleDownloadPdf}
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#ecfdf5] hover:bg-[#d1fae5] border border-[#a7f3d0] text-[#246648] text-xs font-semibold transition-colors"
          >
            <Download size={14} />
            <span>Download PDF Report</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
