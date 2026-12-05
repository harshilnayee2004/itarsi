"use client";

import React, { useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import AttemptDetailsModal from "@/components/modals/AttemptDetailsModal";
import DeleteModal from "@/components/modals/DeleteModal";
import DropAllAttemptsModal from "@/components/modals/DropAllAttemptsModal";
import { useAppStore } from "@/lib/store";
import { Attempt, Mistake } from "@/types";
import DownloadZipModal from "@/components/modals/DownloadZipModal";
import { Eye, Trash2, ChevronLeft, ChevronRight, CheckCircle2, Download } from "lucide-react";

const getPaginationPages = (current: number, total: number) => {
  if (total <= 3) return Array.from({ length: total }, (_, i) => i + 1);
  if (current === 1 || current === 2) return [1, 2, "...", total];
  if (current === total || current === total - 1) return [1, "...", total - 1, total];
  return [1, "...", current, "...", total];
};

export default function AdminAttemptsPage() {
  const { attempts, deleteAttempt, dropAllAttempts, currentUser } = useAppStore();
  const [selectedAttempt, setSelectedAttempt] = useState<Attempt | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [attemptToDelete, setAttemptToDelete] = useState<Attempt | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDropAllOpen, setIsDropAllOpen] = useState(false);
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const isDevMode = process.env.NODE_ENV === "development";

  // Pagination
  const pageSize = 10;
  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = Math.ceil(attempts.length / pageSize) || 1;
  const paginatedAttempts = attempts.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const handleViewAttempt = (attempt: Attempt) => {
    setSelectedAttempt(attempt);
    setIsDetailsOpen(true);
  };

  const handleDeletePrompt = (attempt: Attempt) => {
    setAttemptToDelete(attempt);
    setIsDeleteOpen(true);
  };

  const handleConfirmDelete = () => {
    if (attemptToDelete) {
      deleteAttempt(attemptToDelete.id);
      setAttemptToDelete(null);
    }
  };

  const handleConfirmDropAll = async (password: string) => {
    const res = await dropAllAttempts(password);
    if (res.success) {
      setCurrentPage(1);
      setNotification({
        type: "success",
        message: "All attempt records have been successfully dropped.",
      });
      setTimeout(() => setNotification(null), 4000);
    }
    return res;
  };

  const getStatusBadge = (statusStr?: string, resultStr?: string) => {
    const s = (statusStr || "").toLowerCase();
    const isRunning =
      s === "running" ||
      s === "attempting" ||
      (resultStr || "").toUpperCase() === "IN PROGRESS" ||
      (resultStr || "").toUpperCase() === "IN_PROGRESS" ||
      (resultStr || "").toUpperCase() === "RUNNING";

    if (isRunning) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider border bg-amber-50 text-amber-700 border-amber-200">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
          Running
        </span>
      );
    }

    const isCompleted = s === "ended" || s === "completed";
    return (
      <span
        className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider border ${isCompleted
          ? "bg-slate-100 text-slate-700 border-slate-200"
          : "bg-slate-50 text-slate-600 border-slate-200"
          }`}
      >
        {statusStr || "Ended"}
      </span>
    );
  };

  const getResultBadge = (resultStr?: string) => {
    const r = (resultStr || "").toUpperCase();
    if (r === "IN PROGRESS" || r === "IN_PROGRESS" || r === "RUNNING") {
      return (
        <span className="text-xs text-slate-400 font-mono">-</span>
      );
    }

    const isPass = r === "PASS" || r === "PASSED";
    return (
      <span
        className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider border ${isPass
          ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
          : "bg-rose-50 text-rose-700 border-rose-200"
          }`}
      >
        {resultStr || "N/A"}
      </span>
    );
  };

  const getScorePill = (score: number) => {
    const isHigh = score >= 80;
    const isMid = score >= 60 && score < 80;
    return (
      <div className="flex items-center gap-1 font-mono text-xs">
        <span
          className={`font-bold ${isHigh
            ? "text-[#2e7d5b]"
            : isMid
              ? "text-amber-600"
              : "text-rose-600"
            }`}
        >
          {score}
        </span>
        <span className="text-slate-400 font-normal">/100</span>
      </div>
    );
  };

  const getMistakesSummary = (
    mistakes?: (Mistake | string)[],
  ) => {
    if (!mistakes || mistakes.length === 0) {
      return <span className="text-xs text-slate-400">None</span>;
    }

    const totalPenalties = mistakes.reduce((acc, m) => {
      if (typeof m === "string") return acc + 10;
      return acc + Math.abs(m.penalty || 0);
    }, 0);

    return (
      <div className="text-xs text-slate-700 font-mono">
        <span>{mistakes.length}</span>
        {totalPenalties > 0 && (
          <span className="text-rose-600 font-semibold ml-1.5">
            (-{totalPenalties})
          </span>
        )}
      </div>
    );
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Attempts
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Assessment records, execution statuses, performance metrics, and evaluation reports.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDownloadModalOpen(true)}
              disabled={attempts.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 hover:text-emerald-800 border border-emerald-200/90 font-medium text-xs transition-all shadow-sm group disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              title="Download reports by month as a ZIP archive"
            >
              <Download
                size={14}
                className="text-emerald-600 group-hover:scale-110 transition-transform"
              />
              <span>Download Monthly Reports</span>
            </button>
            {isDevMode && (
              <button
                type="button"
                onClick={() => setIsDropAllOpen(true)}
                disabled={attempts.length === 0}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 hover:text-rose-800 border border-rose-200/90 font-medium text-xs transition-all shadow-sm group disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                title="Development only: Drop all attempt records with admin password confirmation"
              >
                <Trash2
                  size={14}
                  className="text-rose-600 group-hover:scale-110 transition-transform"
                />
                <span>Drop All Attempts</span>
              </button>
            )}
          </div>
        </div>

        {/* Notification Toast */}
        {notification && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2.5 transition-all ${notification.type === "success"
              ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
              : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
          >
            <CheckCircle2 size={16} className="shrink-0 text-[#2e7d5b]" />
            <span className="font-medium">{notification.message}</span>
          </div>
        )}

        {/* Table Card */}
        <div className="glass-card overflow-hidden">
          <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              All Attempts
            </h3>
            <span className="text-xs text-slate-500 font-mono">
              {attempts.length} total
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="custom-table">
              <thead>
                <tr>
                  <th className="w-14">ID</th>
                  <th>Candidate</th>
                  <th>Module</th>
                  <th>Status</th>
                  <th>Result</th>
                  <th>Score</th>
                  <th>Reaction</th>
                  <th>Mistakes</th>
                  <th>Date & Time</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedAttempts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      className="text-center py-8 text-xs text-slate-400"
                    >
                      No attempts recorded.
                    </td>
                  </tr>
                ) : (
                  paginatedAttempts.map((attempt) => (
                    <tr key={attempt.id}>
                      <td className="font-mono text-slate-400 text-xs">
                        #{attempt.id}
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {attempt.user_email}
                        </div>
                      </td>
                      <td>
                        <span className="text-slate-700 text-xs font-medium">
                          {attempt.module_name}
                        </span>
                      </td>
                      <td>
                        {getStatusBadge(
                          attempt.attempt_status,
                          attempt.assessment_result || attempt.result,
                        )}
                      </td>
                      <td>
                        {getResultBadge(
                          attempt.assessment_result || attempt.result,
                        )}
                      </td>
                      <td>{getScorePill(attempt.score ?? 0)}</td>
                      <td>
                        <span className="font-mono text-xs text-slate-700 font-medium">
                          {(() => {
                            const rTime =
                              attempt.performance?.reaction_time_seconds ??
                              attempt.performance?.reaction_time_sec ??
                              (attempt.signal_records && Array.isArray(attempt.signal_records)
                                ? attempt.signal_records.find((r: any) => typeof r.reaction_time_seconds === "number" && r.reaction_time_seconds > 0)?.reaction_time_seconds
                                : undefined);
                            return rTime !== undefined ? `${rTime.toFixed(2)}s` : "-";
                          })()}
                        </span>
                      </td>
                      <td>{getMistakesSummary(attempt.mistakes)}</td>
                      <td
                        className="text-xs text-slate-500"
                        suppressHydrationWarning
                      >
                        {attempt.started_at
                          ? new Date(attempt.started_at).toLocaleString()
                          : "-"}
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleViewAttempt(attempt)}
                            className="p-1.5 rounded-lg bg-[#ecfdf5] text-[#246648] hover:bg-[#d1fae5] border border-[#a7f3d0] transition-colors"
                            title="View Attempt Details"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            onClick={() => handleDeletePrompt(attempt)}
                            className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:text-rose-700 hover:bg-rose-100 transition-colors"
                            title="Delete Attempt"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Footer & Pagination */}
          <div className="px-5 py-3 border-t border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between text-xs text-slate-500">
            <div>
              Showing{" "}
              {attempts.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{" "}
              {Math.min(currentPage * pageSize, attempts.length)} of{" "}
              {attempts.length}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  className="p-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-30 disabled:pointer-events-none text-slate-700 transition-colors shadow-2xs"
                >
                  <ChevronLeft size={14} />
                </button>
                {getPaginationPages(currentPage, totalPages).map(
                  (item, idx) =>
                    item === "..." ? (
                      <span key={`ellipsis-${idx}`} className="px-1 text-slate-400 text-xs font-bold tracking-widest">...</span>
                    ) : (
                      <button
                        key={`page-${item}`}
                        onClick={() => setCurrentPage(item as number)}
                        className={`w-6 h-6 rounded-lg text-xs font-mono font-semibold transition-all ${currentPage === item
                          ? "bg-[#2e7d5b] text-white shadow-xs"
                          : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
                          }`}
                      >
                        {item}
                      </button>
                    )
                )}
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(p + 1, totalPages))
                  }
                  className="p-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-30 disabled:pointer-events-none text-slate-700 transition-colors shadow-2xs"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Modals */}
        <AttemptDetailsModal
          isOpen={isDetailsOpen}
          attempt={selectedAttempt}
          onClose={() => setIsDetailsOpen(false)}
        />

        <DeleteModal
          isOpen={isDeleteOpen}
          title="Delete Attempt"
          message="Are you sure you want to delete this attempt record?"
          itemIdentifier={
            attemptToDelete
              ? `Attempt #${attemptToDelete.id} (${attemptToDelete.user_email})`
              : undefined
          }
          onClose={() => setIsDeleteOpen(false)}
          onConfirm={handleConfirmDelete}
        />

        <DownloadZipModal
          isOpen={isDownloadModalOpen}
          onClose={() => setIsDownloadModalOpen(false)}
          attempts={attempts}
        />

        {isDevMode && (
          <DropAllAttemptsModal
            isOpen={isDropAllOpen}
            currentUser={currentUser}
            totalAttempts={attempts.length}
            onClose={() => setIsDropAllOpen(false)}
            onConfirm={handleConfirmDropAll}
          />
        )}
      </div>
    </AdminLayout>
  );
}
