"use client";

import React, { useCallback, useEffect, useState } from "react";
import UserLayout from "@/components/layout/UserLayout";
import ModuleBarChart from "@/components/dashboard/ModuleBarChart";
import PassFailPieChart from "@/components/dashboard/PassFailPieChart";
import AttemptDetailsModal from "@/components/modals/AttemptDetailsModal";
import {
  formatObjectsVisitedLabel,
  formatTimeSpentLabel,
  getDisplayObjectVisits,
} from "@/components/attempts/ObjectVisitsSummary";
import { useAppStore } from "@/lib/store";
import { Attempt, DashboardSummaryStats, QuestionnaireResult } from "@/types";
import {
  Timer,
  CheckCircle2,
  XCircle,
  Eye,
  Trophy,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

export default function UserDashboardPage() {
  const { currentUser, loading: authLoading } = useAppStore();
  const [selectedAttempt, setSelectedAttempt] = useState<Attempt | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [dashboardStats, setDashboardStats] =
    useState<DashboardSummaryStats | null>(null);
  const [recentAttempts, setRecentAttempts] = useState<Attempt[]>([]);
  const [questionnaireResults, setQuestionnaireResults] = useState<
    QuestionnaireResult[]
  >([]);
  const [loadingData, setLoadingData] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const loadUserDashboard = useCallback(async () => {
    if (!currentUser?.id) return;
    setLoadingData(true);
    setFetchError(null);
    try {
      const tzOffset = new Date().getTimezoneOffset();
      const [dashRes, quizRes] = await Promise.all([
        fetch(
          `/api/dashboard?user_id=${currentUser.id}&tz_offset=${tzOffset}&recent_limit=20&include_telemetry=true`,
          {
            credentials: "include",
            cache: "no-store",
          },
        ),
        fetch(`/api/questionnaire/results?user_id=${currentUser.id}`, {
          credentials: "include",
          cache: "no-store",
        }),
      ]);

      const dashJson = await dashRes.json().catch(() => null);
      if (!dashRes.ok) {
        throw new Error(
          dashJson?.error || `Failed to load dashboard (HTTP ${dashRes.status})`,
        );
      }

      const quizJson = await quizRes.json().catch(() => null);
      if (!quizRes.ok) {
        throw new Error(
          quizJson?.error ||
            `Failed to load questionnaire results (HTTP ${quizRes.status})`,
        );
      }

      setDashboardStats(dashJson?.stats || null);
      setRecentAttempts(
        Array.isArray(dashJson?.recent_attempts) ? dashJson.recent_attempts : [],
      );
      setQuestionnaireResults(
        quizJson && Array.isArray(quizJson.results) ? quizJson.results : [],
      );
    } catch (err: any) {
      setFetchError(err?.message || "Failed to load crew dashboard.");
    } finally {
      setLoadingData(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (authLoading) return;
    if (!currentUser?.id) {
      setLoadingData(false);
      return;
    }
    loadUserDashboard();
  }, [authLoading, currentUser?.id, loadUserDashboard]);

  const isLoading = authLoading || loadingData;

  if (isLoading) {
    return (
      <UserLayout>
        <div className="animate-pulse space-y-5">
          <div className="space-y-1.5">
            <div className="h-6 w-48 bg-slate-200 rounded" />
            <div className="h-3.5 w-80 bg-slate-100 rounded" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-24 bg-slate-100 rounded-xl" />
            <div className="h-24 bg-slate-100 rounded-xl" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="h-80 bg-slate-100 rounded-xl" />
            <div className="h-80 bg-slate-100 rounded-xl" />
          </div>
          <div className="h-56 bg-slate-100 rounded-xl" />
        </div>
      </UserLayout>
    );
  }

  const userStats = {
    labels: dashboardStats?.labels ?? [],
    modules_data: dashboardStats?.modules_data ?? [],
    total_attempts: dashboardStats?.total_attempts ?? 0,
    total_successful: dashboardStats?.total_successful ?? 0,
    total_failed: dashboardStats?.total_failed ?? 0,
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
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
          Running
        </span>
      );
    }

    const isCompleted = s === "ended" || s === "completed";
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider border ${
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
        className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-bold uppercase tracking-wider border ${
          isPass
            ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
            : "bg-rose-50 text-rose-700 border-rose-200"
        }`}
      >
        {resultStr || "FAIL"}
      </span>
    );
  };

  const getScorePill = (score: number) => {
    const isHigh = score >= 80;
    const isMid = score >= 60 && score < 80;
    return (
      <div className="flex items-center gap-1 font-mono text-xs">
        <span
          className={`font-bold ${
            isHigh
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

  return (
    <UserLayout>
      <div className="space-y-5">
        {/* Welcome Header */}
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Crew Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Attempt history, simulation status, and module performance summary for{" "}
            {currentUser?.email || "Crew Member"}.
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
              onClick={loadUserDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold transition-colors shrink-0"
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* 3 Summary Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="glass-card p-4 flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
                Total Attempts
              </span>
              <div className="text-2xl font-bold text-slate-900 font-mono mt-1">
                {userStats.total_attempts}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-center text-[#2e7d5b]">
              <Timer size={20} />
            </div>
          </div>

          <div className="glass-card p-4 flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-emerald-600 uppercase tracking-wider block">
                Successful (Passed)
              </span>
              <div className="text-2xl font-bold text-emerald-700 font-mono mt-1">
                {userStats.total_successful}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 size={20} />
            </div>
          </div>

          <div className="glass-card p-4 flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-rose-600 uppercase tracking-wider block">
                Needs Improvement (Failed)
              </span>
              <div className="text-2xl font-bold text-rose-700 font-mono mt-1">
                {userStats.total_failed}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
              <XCircle size={20} />
            </div>
          </div>
        </div>

        {/* 2-Column Analytics Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Left Column: Module Bar Charts */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Module Attempts (Last 7 Days)
              </h3>
              <span className="text-xs text-slate-500 font-mono">
                Daily volume
              </span>
            </div>

            {userStats.modules_data.map((mod) => (
              <ModuleBarChart
                key={mod.module_id}
                moduleName={mod.module_name}
                totalAttempts={mod.total_attempts}
                labels={userStats.labels}
                counts={mod.daily_attempt_counts}
              />
            ))}
          </div>

          {/* Right Column: Overall Pass/Fail Ratio */}
          <div className="glass-card p-5 sticky top-16">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2ece5]">
              <div>
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Pass / Fail Ratio
                </h3>
                <span className="text-xs text-slate-500">
                  Overall attempt results
                </span>
              </div>
              <span className="text-xs font-mono font-medium text-[#2e7d5b] bg-[#ecfdf5] border border-[#a7f3d0] px-2 py-0.5 rounded-full">
                {userStats.total_attempts} Total
              </span>
            </div>

            <PassFailPieChart
              successful={userStats.total_successful}
              failed={userStats.total_failed}
            />
          </div>
        </div>

        {/* Recent Attempts History Table */}
        <div className="glass-card overflow-hidden">
          <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                My Recent Simulation Attempts & Status
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Detailed execution status and evaluation results
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono">
              {(userStats.recent_attempts || []).length} recent
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="custom-table">
              <thead>
                <tr>
                  <th className="w-14">ID</th>
                  <th>Module</th>
                  <th>Attempt Status</th>
                  <th>Result</th>
                  <th>Score</th>
                  <th>Objects Visited</th>
                  <th>Date & Time</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {fetchError ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="text-center py-8 text-xs text-rose-600"
                    >
                      Unable to load attempts. Click Retry above to try again.
                    </td>
                  </tr>
                ) : !userStats.recent_attempts ||
                userStats.recent_attempts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="text-center py-8 text-xs text-slate-400"
                    >
                      No attempts recorded yet.
                    </td>
                  </tr>
                ) : (
                  userStats.recent_attempts.map((attempt) => {
                    const visitEntries = getDisplayObjectVisits(attempt);
                    return (
                    <tr key={attempt.id}>
                      <td className="font-mono text-slate-400 text-xs">
                        #{attempt.id}
                      </td>
                      <td>
                        <span className="text-slate-800 text-xs font-semibold">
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
                        <div className="space-y-1">
                          {visitEntries.map((entry, idx) => (
                            <div
                              key={`${entry.module_id}::${entry.submodule_id || idx}`}
                              className="text-[11px] font-mono text-slate-700"
                            >
                              <div
                                title={
                                  entry.is_expected_total
                                    ? "Expected submodule object count."
                                    : undefined
                                }
                                className={
                                  entry.exceeds_expected_total
                                    ? "text-amber-700 font-semibold"
                                    : ""
                                }
                              >
                                {visitEntries.length > 1 || entry.submodule_id
                                  ? `${entry.display_title}: ${formatObjectsVisitedLabel(entry)}`
                                  : formatObjectsVisitedLabel(entry)}
                                {entry.is_expected_total && (
                                  <span className="ml-1 font-sans text-[10px] text-slate-400 font-normal">
                                    (expected)
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {formatTimeSpentLabel(entry.total_duration_seconds)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td
                        className="text-xs text-slate-500"
                        suppressHydrationWarning
                      >
                        {attempt.started_at
                          ? new Date(attempt.started_at).toLocaleString()
                          : "-"}
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => handleViewAttempt(attempt)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#246648] border border-[#a7f3d0] text-xs font-medium transition-colors"
                          title="View attempt details"
                        >
                          <Eye size={13} />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* VR Questionnaire Scores */}
        <div className="glass-card overflow-hidden">
          <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy size={15} className="text-[#2e7d5b]" />
              <div>
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  My VR Questionnaire Scores
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Correct answers out of total submitted from VR
                </p>
              </div>
            </div>
            <span className="text-xs text-slate-500 font-mono">
              {questionnaireResults.length} recorded
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="custom-table">
              <thead>
                <tr>
                  <th className="w-14">ID</th>
                  <th>Score</th>
                  <th>Percentage</th>
                  <th>Submitted At</th>
                </tr>
              </thead>
              <tbody>
                {fetchError ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="text-center py-6 text-xs text-rose-600"
                    >
                      Unable to load questionnaire scores. Click Retry above.
                    </td>
                  </tr>
                ) : questionnaireResults.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="text-center py-6 text-xs text-slate-400"
                    >
                      No VR questionnaire scores recorded yet.
                    </td>
                  </tr>
                ) : (
                  questionnaireResults.map((r) => (
                    <tr key={r.id}>
                      <td className="font-mono text-slate-400 text-xs">
                        #{r.id}
                      </td>
                      <td className="font-mono text-xs font-bold text-slate-900">
                        {r.correct_answers} / {r.total_questions}
                      </td>
                      <td>
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-bold border ${
                            r.score_percentage >= 60
                              ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {r.score_percentage}%
                        </span>
                      </td>
                      <td
                        className="text-xs text-slate-500"
                        suppressHydrationWarning
                      >
                        {r.submitted_at
                          ? new Date(r.submitted_at).toLocaleString()
                          : "-"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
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
    </UserLayout>
  );
}
