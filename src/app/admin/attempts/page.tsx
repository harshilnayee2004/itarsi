"use client";

import React, { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import AttemptDetailsModal from "@/components/modals/AttemptDetailsModal";
import DeleteModal from "@/components/modals/DeleteModal";
import DropAllAttemptsModal from "@/components/modals/DropAllAttemptsModal";
import { useAppStore } from "@/lib/store";
import { Attempt, Mistake, PaginationMeta } from "@/types";
import DownloadZipModal from "@/components/modals/DownloadZipModal";
import {
  Eye,
  Trash2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Download,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

const getPaginationPages = (current: number, total: number) => {
  if (total <= 3) return Array.from({ length: total }, (_, i) => i + 1);
  if (current === 1 || current === 2) return [1, 2, "...", total];
  if (current === total || current === total - 1) return [1, "...", total - 1, total];
  return [1, "...", current, "...", total];
};

export default function AdminAttemptsPage() {
  const { deleteAttempt, dropAllAttempts, currentUser, loading: authLoading } =
    useAppStore();
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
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

  // Server-side Pagination (20 per page)
  const pageSize = 20;
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: pageSize,
    total: 0,
    total_pages: 1,
  });

  const loadAttempts = useCallback(
    async (page: number) => {
      setLoading(true);
      setFetchError(null);
      try {
        const res = await fetch(
          `/api/attempts?page=${page}&limit=${pageSize}&slim=1`,
          {
            credentials: "include",
            cache: "no-store",
          },
        );
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            data?.error || `Failed to load attempts (HTTP ${res.status})`,
          );
        }
        const items = Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data)
            ? data
            : [];
        setAttempts(items);
        if (data?.pagination) {
          setPagination(data.pagination);
        } else {
          setPagination({
            page,
            limit: pageSize,
            total: items.length,
            total_pages: Math.max(1, Math.ceil(items.length / pageSize)),
          });
        }
      } catch (err: any) {
        setFetchError(err?.message || "Failed to load attempt records.");
      } finally {
        setLoading(false);
      }
    },
    [pageSize],
  );

  useEffect(() => {
    if (authLoading) return;
    loadAttempts(currentPage);
  }, [authLoading, currentPage, loadAttempts]);

  const totalPages = Math.max(1, pagination.total_pages);
  const totalCount = pagination.total;
  const paginatedAttempts = attempts;

  const handleViewAttempt = (attempt: Attempt) => {
    setSelectedAttempt(attempt);
    setIsDetailsOpen(true);
  };

  const handleDeletePrompt = (attempt: Attempt) => {
    setAttemptToDelete(attempt);
    setIsDeleteOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (attemptToDelete) {
      const ok = await deleteAttempt(attemptToDelete.id);
      setAttemptToDelete(null);
      if (ok) {
        const nextPage =
          attempts.length === 1 && currentPage > 1 ? currentPage - 1 : currentPage;
        if (nextPage !== currentPage) {
          setCurrentPage(nextPage);
        } else {
          await loadAttempts(nextPage);
        }
      } else {
        setNotification({
          type: "error",
          message: "Failed to delete attempt record.",
        });
      }
    }
  };

  const handleConfirmDropAll = async (password: string) => {
    const res = await dropAllAttempts(password);
    if (res.success) {
      setCurrentPage(1);
      await loadAttempts(1);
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
    const isMid = score > 60 && score < 80;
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
              disabled={loading || totalCount === 0}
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
                disabled={loading || totalCount === 0}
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

        {/* Error Banner */}
        {fetchError && (
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0 text-rose-600" />
              <span className="font-medium">{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={() => loadAttempts(currentPage)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold transition-colors shrink-0"
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Table Card */}
        <div className="glass-card overflow-hidden">
          <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              All Attempts
            </h3>
            {loading ? (
              <span className="inline-block h-4 w-16 bg-slate-200 rounded animate-pulse" />
            ) : (
              <span className="text-xs text-slate-500 font-mono">
                {totalCount} total
              </span>
            )}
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
                  <th>Date & Time</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={`skeleton-${idx}`} className="animate-pulse">
                      <td><div className="h-3.5 w-8 bg-slate-200 rounded" /></td>
                      <td><div className="h-3.5 w-40 bg-slate-200 rounded" /></td>
                      <td><div className="h-3.5 w-32 bg-slate-100 rounded" /></td>
                      <td><div className="h-5 w-16 bg-slate-100 rounded" /></td>
                      <td><div className="h-5 w-14 bg-slate-100 rounded" /></td>
                      <td><div className="h-3.5 w-12 bg-slate-100 rounded" /></td>
                      <td><div className="h-3.5 w-28 bg-slate-100 rounded" /></td>
                      <td className="text-right">
                        <div className="inline-flex gap-1.5">
                          <div className="h-7 w-7 bg-slate-100 rounded-lg" />
                          <div className="h-7 w-7 bg-slate-100 rounded-lg" />
                        </div>
                      </td>
                    </tr>
                  ))
                ) : fetchError ? (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-xs text-rose-600">
                      Unable to load attempts. Use Retry above to try again.
                    </td>
                  </tr>
                ) : paginatedAttempts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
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
                          attempt.attempt_status?.toLowerCase() === "running"
                            ? "RUNNING"
                            : typeof attempt.score === "number"
                              ? attempt.score > 60
                                ? "PASS"
                                : "FAIL"
                              : attempt.assessment_result || attempt.result,
                        )}
                      </td>
                      <td>{getScorePill(attempt.score ?? 0)}</td>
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
              {loading
                ? "Loading attempts..."
                : `Showing ${totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1} to ${Math.min(currentPage * pageSize, totalCount)} of ${totalCount}`}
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
          totalAttempts={totalCount}
        />

        {isDevMode && (
          <DropAllAttemptsModal
            isOpen={isDropAllOpen}
            currentUser={currentUser}
            totalAttempts={totalCount}
            onClose={() => setIsDropAllOpen(false)}
            onConfirm={handleConfirmDropAll}
          />
        )}
      </div>
    </AdminLayout>
  );
}
