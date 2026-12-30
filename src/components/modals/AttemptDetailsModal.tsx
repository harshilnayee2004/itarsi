"use client";

import React from "react";
import { Attempt } from "@/types";
import AssessmentPerformanceView from "../attempts/AssessmentPerformanceView";
import ObjectVisitsSummary from "../attempts/ObjectVisitsSummary";
import { generateAttemptPdf } from "@/lib/pdfGenerator";
import { X, Download } from "lucide-react";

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
  if (!isOpen || !attempt) return null;

  const isPassed =
    (attempt.assessment_result || attempt.result || "").toUpperCase() ===
    "PASS";

  const handleDownloadPdf = () => {
    generateAttemptPdf(attempt);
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
              <span className="font-mono text-[#2e7d5b]">#{attempt.id}</span>
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider border ${
                isPassed
                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                  : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
            >
              {attempt.assessment_result || attempt.result}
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
                {attempt.user_email}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px] font-medium">
                Module
              </span>
              <strong className="text-slate-800 font-semibold block">
                {attempt.module_name}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px] font-medium">
                Status
              </span>
              <span className="inline-flex items-center gap-1.5 mt-0.5">
                {(attempt.attempt_status || "").toLowerCase() === "running" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                    Running
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-semibold uppercase tracking-wider bg-[#ecfdf5] text-[#246648] border border-[#a7f3d0]">
                    {attempt.attempt_status || "Ended"}
                  </span>
                )}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px] font-medium">
                Timestamp
              </span>
              <span className="text-slate-700">
                {attempt.started_at
                  ? new Date(attempt.started_at).toLocaleString()
                  : "-"}
              </span>
            </div>
          </div>

          {/* Per-Module Object Visits */}
          <ObjectVisitsSummary attempt={attempt} />

          {/* Assessment Performance View */}
          <AssessmentPerformanceView attempt={attempt} />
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
