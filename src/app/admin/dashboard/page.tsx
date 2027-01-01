"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AdminLayout from "@/components/layout/AdminLayout";
import AttemptsChart from "@/components/dashboard/AttemptsChart";
import AttemptDetailsModal from "@/components/modals/AttemptDetailsModal";
import { useAppStore } from "@/lib/store";
import { Attempt, DashboardSummaryStats } from "@/types";
import {
  Users,
  Timer,
  ArrowUpRight,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

export default function AdminDashboardPage() {
  const { loading: authLoading } = useAppStore();
  const [stats, setStats] = useState<DashboardSummaryStats | null>(null);
  const [recentAttempts, setRecentAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedAttempt, setSelectedAttempt] = useState<Attempt | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const tzOffset = new Date().getTimezoneOffset();
      const res = await fetch(
        `/api/dashboard?tz_offset=${tzOffset}&recent_limit=5`,
        {
          credentials: "include",
          cache: "no-store",
        },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          data?.error || `Failed to load dashboard (HTTP ${res.status})`,
        );
      }
      setStats(data?.stats || null);
      setRecentAttempts(
        Array.isArray(data?.recent_attempts) ? data.recent_attempts : [],
      );
    } catch (err: any) {
      setFetchError(err?.message || "Failed to load admin dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    loadDashboard();
  }, [authLoading, loadDashboard]);

  if (authLoading || loading) {
    return (
      <AdminLayout>
        <div className="animate-pulse space-y-5">
          <div className="space-y-1.5">
            <div className="h-6 w-36 bg-slate-200 rounded" />
            <div className="h-3.5 w-80 bg-slate-100 rounded" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-28 bg-slate-100 rounded-xl" />
            <div className="h-28 bg-slate-100 rounded-xl" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 h-72 bg-slate-100 rounded-xl" />
            <div className="h-72 bg-slate-100 rounded-xl" />
          </div>
        </div>
      </AdminLayout>
    );
  }

  const dailyCounts = (stats?.labels || []).map((_, dayIdx) =>
    (stats?.module_stats || []).reduce(
      (sum, mod) => sum + (mod.daily_attempt_counts[dayIdx] || 0),
      0,
    ),
  );
  const counts = {
    users: stats?.total_users ?? 0,
    attempts: stats?.total_attempts ?? 0,
  };
  const attemptStats = {
    labels: stats?.labels ?? [],
    counts: dailyCounts,
    recent_attempts: recentAttempts,
  };

  const handleViewAttempt = (attempt: Attempt) => {
    setSelectedAttempt(attempt);
    setIsDetailsOpen(true);
  };

  const getStatusBadge = (status?: string, result?: string) => {
    const s = (status || "").toLowerCase();
    const isRunning =
      s === "running" ||
      s === "attempting" ||
      (result || "").toUpperCase() === "IN PROGRESS" ||
      (result || "").toUpperCase() === "IN_PROGRESS";

    if (isRunning) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
          Running
        </span>
      );
    }

    const isCompleted = s === "ended" || s === "completed";
    return (
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider border ${
          isCompleted
            ? "bg-slate-100 text-slate-700 border-slate-200"
            : "bg-slate-50 text-slate-600 border-slate-200"
        }`}
      >
        {status || "Ended"}
      </span>
    );
  };

  const getResultBadge = (resultStr?: string) => {
    const r = (resultStr || "").toUpperCase();
    if (r === "IN PROGRESS" || r === "IN_PROGRESS" || r === "RUNNING") {
      return null;
    }
    const isPass = r === "PASS" || r === "PASSED";
    return (
      <span
        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded uppercase border ${
          isPass
            ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
            : "bg-rose-50 text-rose-700 border-rose-200"
        }`}
      >
        {resultStr || "FAIL"}
      </span>
    );
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        {/* Header */}
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Overview of registered users, attempt statuses, and simulation evaluation metrics.
          </p>
        </div>

        {/* Error Banner */}
        {fetchError && (
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0 text-rose-600" />
              <span className="font-medium">{fetchError}</span>
            </div>
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold transition-colors shrink-0"
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Top 2 Stat Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Registered Users Card */}
          <Link
            href="/admin/users"
            className="glass-card glass-card-hover p-5 flex items-center justify-between group"
          >
            <div>
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
                Registered Users
              </span>
              <div className="text-3xl font-bold text-slate-900 font-mono mt-1 group-hover:text-[#2e7d5b] transition-colors">
                {fetchError ? "—" : counts.users}
              </div>
              <span className="text-xs text-slate-500 mt-2 flex items-center gap-1">
                <span>View user accounts</span>
                <ArrowUpRight size={12} className="text-[#2e7d5b]" />
              </span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-center text-[#2e7d5b] group-hover:scale-105 transition-transform">
              <Users size={22} />
            </div>
          </Link>

          {/* Total Attempts Card */}
          <Link
            href="/admin/attempts"
            className="glass-card glass-card-hover p-5 flex items-center justify-between group"
          >
            <div>
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
                Total Attempts
              </span>
              <div className="text-3xl font-bold text-slate-900 font-mono mt-1 group-hover:text-[#2e7d5b] transition-colors">
                {fetchError ? "—" : counts.attempts}
              </div>
              <span className="text-xs text-slate-500 mt-2 flex items-center gap-1">
                <span>View attempt records</span>
                <ArrowUpRight size={12} className="text-[#2e7d5b]" />
              </span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-center text-[#2e7d5b] group-hover:scale-105 transition-transform">
              <Timer size={22} />
            </div>
          </Link>
        </div>

        {/* Charts & Recent Activity Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Attempts Last 7 Days Chart (2 Columns) */}
          <div className="lg:col-span-2 glass-card p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Attempts (Last 7 Days)
                </h3>
                <span className="text-[11px] text-slate-500 font-mono">
                  Daily volume
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-5">
                Recorded attempt counts across the last 7 calendar days.
              </p>

              <AttemptsChart
                labels={attemptStats.labels}
                counts={attemptStats.counts}
              />
            </div>
          </div>

          {/* Recent Attempts (1 Column) */}
          <div className="glass-card p-5 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Recent Attempts
              </h3>
              <Link
                href="/admin/attempts"
                className="text-xs text-[#2e7d5b] hover:text-[#246648] font-semibold"
              >
                View all
              </Link>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              Latest recorded simulation runs with attempt status & results.
            </p>

            <div className="space-y-2.5 flex-1 overflow-y-auto">
              {fetchError ? (
                <div className="text-center py-6 text-xs text-rose-600">
                  Unable to load recent attempts.
                </div>
              ) : attemptStats.recent_attempts.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400">
                  No attempts recorded.
                </div>
              ) : (
                attemptStats.recent_attempts.map((attempt) => (
                  <button
                    type="button"
                    key={attempt.id}
                    onClick={() => handleViewAttempt(attempt)}
                    className="w-full text-left p-2.5 rounded-lg bg-[#f8faf9] border border-[#e2ece5] space-y-1.5 hover:border-[#a7f3d0] hover:bg-emerald-50/20 transition-all cursor-pointer block"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-mono text-xs">
                        <span className="font-semibold text-slate-800">
                          #{attempt.id}
                        </span>
                        <span className="text-slate-500 font-normal">
                          ({attempt.score ?? 0}/100)
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        {getStatusBadge(
                          attempt.attempt_status,
                          attempt.assessment_result || attempt.result,
                        )}
                        {getResultBadge(
                          attempt.assessment_result || attempt.result,
                        )}
                      </div>
                    </div>
                    <div className="text-xs text-slate-700 font-medium truncate">
                      {attempt.user_email}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="text-[#2e7d5b] font-medium">
                        {attempt.module_name}
                      </span>
                      <span suppressHydrationWarning>
                        {attempt.started_at
                          ? new Date(attempt.started_at).toLocaleTimeString(
                              [],
                              { hour: "2-digit", minute: "2-digit" },
                            )
                          : "-"}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Attempt Details Modal */}
      {selectedAttempt && (
        <AttemptDetailsModal
          attempt={selectedAttempt}
          isOpen={isDetailsOpen}
          onClose={() => setIsDetailsOpen(false)}
        />
      )}
    </AdminLayout>
  );
}
