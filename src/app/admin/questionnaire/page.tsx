"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Edit2,
  HelpCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
  XCircle,
} from "lucide-react";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import DeleteModal from "@/components/modals/DeleteModal";
import QuestionModal from "@/components/modals/QuestionModal";
import { MODULE_CATALOG, MODULE_ID_TO_NAME } from "@/lib/constants";
import type {
  Question,
  QuestionnaireResult,
  QuestionOptionKey,
} from "@/types";

type TabType = "questions" | "results";

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];

const SUBMODULE_ID_TO_NAME: Record<string, string> = Object.fromEntries(
  MODULE_CATALOG.flatMap((m) => m.submodules.map((s) => [s.id, s.name])),
);

function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return dateStr;
  }
}

export default function AdminQuestionnairePage() {
  const [activeTab, setActiveTab] = useState<TabType>("questions");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [results, setResults] = useState<QuestionnaireResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [submoduleFilter, setSubmoduleFilter] = useState<string>("all");

  // Question modal state
  const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);
  const [selectedQuestion, setSelectedQuestion] = useState<Question | null>(
    null,
  );

  // Delete modal state
  const [questionToDelete, setQuestionToDelete] = useState<Question | null>(
    null,
  );
  const [resultToDelete, setResultToDelete] =
    useState<QuestionnaireResult | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  // Result detail modal
  const [selectedResult, setSelectedResult] =
    useState<QuestionnaireResult | null>(null);

  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const showToast = (type: "success" | "error", message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const [qRes, rRes] = await Promise.all([
        fetch("/api/questions?include_inactive=true&include_answer=true", {
          credentials: "include",
          cache: "no-store",
        }),
        fetch("/api/questionnaire/results", {
          credentials: "include",
          cache: "no-store",
        }),
      ]);

      const qData = await qRes.json().catch(() => null);
      const rData = await rRes.json().catch(() => null);

      if (!qRes.ok) {
        throw new Error(
          qData?.error || `Failed to load questions (HTTP ${qRes.status})`,
        );
      }
      if (!rRes.ok) {
        throw new Error(
          rData?.error ||
            `Failed to load questionnaire results (HTTP ${rRes.status})`,
        );
      }

      setQuestions(Array.isArray(qData?.questions) ? qData.questions : []);
      setResults(Array.isArray(rData?.results) ? rData.results : []);
    } catch (err: any) {
      console.error("Failed to load questionnaire data:", err);
      setFetchError(err?.message || "Failed to load questionnaire data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredQuestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return questions.filter((item) => {
      if (moduleFilter === "general" && item.module_id !== null) {
        return false;
      }
      if (
        moduleFilter !== "all" &&
        moduleFilter !== "general" &&
        item.module_id !== Number(moduleFilter)
      ) {
        return false;
      }
      if (submoduleFilter !== "all") {
        if (submoduleFilter === "none" && item.submodule_id) return false;
        if (
          submoduleFilter !== "none" &&
          item.submodule_id !== submoduleFilter
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        item.question_text.toLowerCase().includes(q) ||
        item.option_a.toLowerCase().includes(q) ||
        item.option_b.toLowerCase().includes(q) ||
        item.option_c.toLowerCase().includes(q) ||
        item.option_d.toLowerCase().includes(q) ||
        String(item.id).includes(q)
      );
    });
  }, [questions, searchQuery, moduleFilter, submoduleFilter]);

  const filteredResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return results;
    return results.filter(
      (item) =>
        item.user_email.toLowerCase().includes(q) ||
        (item.user_name || "").toLowerCase().includes(q) ||
        String(item.user_id).includes(q),
    );
  }, [results, searchQuery]);

  const handleOpenAdd = () => {
    setSelectedQuestion(null);
    setIsQuestionModalOpen(true);
  };

  const handleOpenEdit = (q: Question) => {
    setSelectedQuestion(q);
    setIsQuestionModalOpen(true);
  };

  const handleSaveQuestion = async (payload: {
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: QuestionOptionKey;
    language: "en" | "hi";
    module_id: number | null;
    submodule_id: string | null;
    is_active: boolean;
  }): Promise<{ success: boolean; error?: string }> => {
    try {
      const url = selectedQuestion
        ? `/api/questions/${selectedQuestion.id}`
        : "/api/questions";
      const method = selectedQuestion ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          success: false,
          error: data.error || "Failed to save question.",
        };
      }

      await loadData();
      showToast(
        "success",
        selectedQuestion
          ? `Question #${selectedQuestion.id} updated.`
          : "New question added to the VR questionnaire.",
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || "Network error." };
    }
  };

  const handleToggleActive = async (q: Question) => {
    try {
      const res = await fetch(`/api/questions/${q.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !q.is_active }),
      });
      if (res.ok) {
        setQuestions((prev) =>
          prev.map((item) =>
            item.id === q.id ? { ...item, is_active: !q.is_active } : item,
          ),
        );
      }
    } catch (err) {
      console.error("Toggle active error:", err);
    }
  };

  const handleDeletePromptQuestion = (q: Question) => {
    setResultToDelete(null);
    setQuestionToDelete(q);
    setIsDeleteModalOpen(true);
  };

  const handleDeletePromptResult = (r: QuestionnaireResult) => {
    setQuestionToDelete(null);
    setResultToDelete(r);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (questionToDelete) {
      const res = await fetch(`/api/questions/${questionToDelete.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setQuestions((prev) =>
          prev.filter((item) => item.id !== questionToDelete.id),
        );
        showToast("success", `Question #${questionToDelete.id} deleted.`);
      } else {
        showToast("error", "Failed to delete question.");
      }
      setQuestionToDelete(null);
    } else if (resultToDelete) {
      const res = await fetch(
        `/api/questionnaire/results?id=${resultToDelete.id}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        setResults((prev) =>
          prev.filter((item) => item.id !== resultToDelete.id),
        );
        showToast("success", `Result #${resultToDelete.id} deleted.`);
      } else {
        showToast("error", "Failed to delete result.");
      }
      setResultToDelete(null);
    }
  };

  const getOptionText = (q: Question, key: QuestionOptionKey) => {
    if (key === "A") return q.option_a;
    if (key === "B") return q.option_b;
    if (key === "C") return q.option_c;
    return q.option_d;
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Questionnaire Setup
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Create unlimited 4-option questions for VR evaluation and review
              user scores.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={loadData}
              className="px-3 py-1.5 rounded-lg border border-[#e2ece5] bg-white hover:bg-[#f0f9f4] text-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAdd}
              className="btn-primary flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
            >
              <Plus size={14} />
              <span>Add Question</span>
            </button>
          </div>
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
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold transition-colors shrink-0"
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          </div>
        )}

        {/* Toast Notification */}
        {notification && (
          <div
            className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
              notification.type === "success"
                ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#246648]"
                : "bg-rose-50 border-rose-200 text-rose-700"
            }`}
          >
            {notification.type === "success" ? (
              <CheckCircle2 size={15} />
            ) : (
              <XCircle size={15} />
            )}
            <span>{notification.message}</span>
          </div>
        )}

        {/* Tabs + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex p-1 rounded-xl bg-white/80 border border-[#e2ece5] gap-1 self-start">
            <button
              type="button"
              onClick={() => setActiveTab("questions")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === "questions"
                  ? "bg-[#ecfdf5] text-[#2e7d5b] border border-[#a7f3d0]"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <HelpCircle size={14} />
              <span>Questions ({questions.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("results")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === "results"
                  ? "bg-[#ecfdf5] text-[#2e7d5b] border border-[#a7f3d0]"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Trophy size={14} />
              <span>VR Results ({results.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {activeTab === "questions" && (
              <>
                <select
                  value={moduleFilter}
                  onChange={(e) => {
                    setModuleFilter(e.target.value);
                    setSubmoduleFilter("all");
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#e2ece5] bg-white text-xs text-slate-700 font-medium focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] cursor-pointer"
                  aria-label="Filter questions by module"
                >
                  <option value="all">All Modules</option>
                  <option value="general">General (All)</option>
                  {MODULE_CATALOG.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      Module {m.id}: {m.name}
                    </option>
                  ))}
                </select>
                {(() => {
                  const selectedMod = MODULE_CATALOG.find(
                    (m) => String(m.id) === moduleFilter,
                  );
                  if (!selectedMod || selectedMod.submodules.length === 0) {
                    return null;
                  }
                  return (
                    <select
                      value={submoduleFilter}
                      onChange={(e) => setSubmoduleFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-lg border border-[#e2ece5] bg-white text-xs text-slate-700 font-medium focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] cursor-pointer"
                      aria-label="Filter questions by submodule"
                    >
                      <option value="all">All Submodules</option>
                      <option value="none">Module-wide</option>
                      {selectedMod.submodules.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.id}: {sub.name}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </>
            )}

            <div className="relative flex-1 sm:w-64 sm:flex-initial">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === "questions"
                    ? "Search questions or options..."
                    : "Search by Crew ID or name..."
                }
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#e2ece5] bg-white text-xs focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b]"
              />
            </div>
          </div>
        </div>

        {/* Tab 1: Questions Bank */}
        {activeTab === "questions" && (
          <div className="glass-card overflow-hidden">
            <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Configured Questions
              </h3>
              {loading ? (
                <span className="inline-block h-4 w-24 bg-slate-200 rounded animate-pulse" />
              ) : (
                <span className="text-xs text-slate-500 font-mono">
                  {questions.filter((q) => q.is_active).length} active /{" "}
                  {questions.length} total
                </span>
              )}
            </div>

            {loading ? (
              <div className="p-5 space-y-3 animate-pulse">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={`q-skel-${idx}`}
                    className="p-4 rounded-xl border border-slate-100 bg-white space-y-2.5"
                  >
                    <div className="h-3.5 w-32 bg-slate-200 rounded" />
                    <div className="h-4 w-3/4 bg-slate-200 rounded" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="h-8 bg-slate-100 rounded-lg" />
                      <div className="h-8 bg-slate-100 rounded-lg" />
                    </div>
                  </div>
                ))}
              </div>
            ) : fetchError ? (
              <div className="p-8 text-center text-xs text-rose-600">
                Unable to load questions. Click Retry above to try again.
              </div>
            ) : filteredQuestions.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <ClipboardList size={28} className="mx-auto text-slate-300" />
                <p className="text-xs text-slate-500 font-medium">
                  {questions.length === 0
                    ? "No questions configured yet. Click 'Add Question' to create your first VR question."
                    : "No questions match your search."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#e2ece5]">
                {filteredQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className={`p-4 sm:p-5 transition-colors ${
                      q.is_active ? "bg-white/60" : "bg-slate-50/70 opacity-75"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-2.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] text-slate-400 font-mono">
                            #{idx + 1}
                          </span>
                          {q.module_id ? (
                            <span className="px-2 py-0.5 rounded bg-[#ecfdf5] text-[#246648] border border-[#a7f3d0] text-[10px] font-medium">
                              {MODULE_ID_TO_NAME[q.module_id] ||
                                `Module ${q.module_id}`}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-medium">
                              General (All)
                            </span>
                          )}
                          {q.submodule_id && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-medium">
                              {SUBMODULE_ID_TO_NAME[q.submodule_id] ||
                                q.submodule_id}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleActive(q)}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border transition-colors ${
                              q.is_active
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                            }`}
                          >
                            {q.is_active ? "Active" : "Inactive"}
                          </button>
                        </div>

                        <p className="text-sm font-semibold text-slate-900 leading-snug">
                          {q.question_text}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {OPTION_KEYS.map((key) => {
                            const isCorrect = q.correct_option === key;
                            return (
                              <div
                                key={key}
                                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
                                  isCorrect
                                    ? "bg-[#ecfdf5] border-[#a7f3d0] text-[#246648] font-semibold"
                                    : "bg-white border-[#e2ece5] text-slate-600"
                                }`}
                              >
                                <span
                                  className={`w-5 h-5 rounded flex items-center justify-center font-mono text-[11px] font-bold shrink-0 ${
                                    isCorrect
                                      ? "bg-[#2e7d5b] text-white"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {key}
                                </span>
                                <span className="flex-1 break-words">
                                  {getOptionText(q, key)}
                                </span>
                                {isCorrect && (
                                  <CheckCircle2
                                    size={14}
                                    className="text-[#2e7d5b] shrink-0"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(q)}
                          className="p-2 rounded-lg border border-[#e2ece5] bg-white hover:bg-[#ecfdf5] text-slate-600 hover:text-[#2e7d5b] transition-colors"
                          title="Edit question"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePromptQuestion(q)}
                          className="p-2 rounded-lg border border-[#e2ece5] bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition-colors"
                          title="Delete question"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: VR Results */}
        {activeTab === "results" && (
          <div className="glass-card overflow-hidden">
            <div className="px-5 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Submitted Questionnaire Scores
              </h3>
              {loading ? (
                <span className="inline-block h-4 w-20 bg-slate-200 rounded animate-pulse" />
              ) : (
                <span className="text-xs text-slate-500 font-mono">
                  {filteredResults.length} records
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th className="w-16">ID</th>
                    <th>Crew ID / User</th>
                    <th>Scope</th>
                    <th>Score</th>
                    <th>Percentage</th>
                    <th>Submitted At</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={`res-skel-${idx}`} className="animate-pulse">
                        <td><div className="h-3.5 w-8 bg-slate-200 rounded" /></td>
                        <td><div className="h-3.5 w-36 bg-slate-200 rounded" /></td>
                        <td><div className="h-3.5 w-24 bg-slate-100 rounded" /></td>
                        <td><div className="h-3.5 w-14 bg-slate-100 rounded" /></td>
                        <td><div className="h-5 w-12 bg-slate-100 rounded" /></td>
                        <td><div className="h-3.5 w-28 bg-slate-100 rounded" /></td>
                        <td><div className="h-6 w-14 bg-slate-100 rounded ml-auto" /></td>
                      </tr>
                    ))
                  ) : fetchError ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="text-center py-8 text-xs text-rose-600"
                      >
                        Unable to load questionnaire results. Click Retry above.
                      </td>
                    </tr>
                  ) : filteredResults.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="text-center py-8 text-xs text-slate-400"
                      >
                        No VR questionnaire results recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredResults.map((r) => {
                      const isPass = r.score_percentage >= 60;
                      return (
                        <tr key={r.id}>
                          <td className="font-mono text-xs text-slate-500">
                            #{r.id}
                          </td>
                          <td>
                            <div className="text-xs font-semibold text-slate-900">
                              {r.user_email}
                            </div>
                            {r.user_name && (
                              <div className="text-[11px] text-slate-500">
                                {r.user_name}
                              </div>
                            )}
                          </td>
                          <td className="text-xs text-slate-600">
                            {r.module_id
                              ? MODULE_ID_TO_NAME[r.module_id] ||
                                `Module ${r.module_id}`
                              : "General"}
                          </td>
                          <td className="font-mono text-xs font-bold text-slate-900">
                            {r.correct_answers} / {r.total_questions}
                          </td>
                          <td>
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-bold border ${
                                isPass
                                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                                  : "bg-rose-50 text-rose-700 border-rose-200"
                              }`}
                            >
                              {r.score_percentage}%
                            </span>
                          </td>
                          <td className="text-xs text-slate-500">
                            {formatDateTime(r.submitted_at)}
                          </td>
                          <td className="text-right">
                            <div className="inline-flex items-center gap-1">
                              {r.answers && r.answers.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedResult(r)}
                                  className="px-2 py-1 rounded border border-[#e2ece5] bg-white hover:bg-[#ecfdf5] text-[11px] font-medium text-slate-700 hover:text-[#2e7d5b]"
                                >
                                  Details
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeletePromptResult(r)}
                                className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                title="Delete result"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Question Modal */}
      <QuestionModal
        isOpen={isQuestionModalOpen}
        onClose={() => setIsQuestionModalOpen(false)}
        onSave={handleSaveQuestion}
        questionToEdit={selectedQuestion}
      />

      {/* Delete Confirmation Modal */}
      <DeleteModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
        title={questionToDelete ? "Delete Question" : "Delete Result"}
        message={
          questionToDelete
            ? "Are you sure you want to delete this question? It will no longer appear in VR."
            : "Are you sure you want to delete this user's questionnaire result?"
        }
        itemIdentifier={
          questionToDelete
            ? `Q#${questionToDelete.id}: ${questionToDelete.question_text}`
            : resultToDelete
              ? `Result #${resultToDelete.id} (${resultToDelete.user_email}: ${resultToDelete.correct_answers}/${resultToDelete.total_questions})`
              : undefined
        }
      />

      {/* Result Answer Breakdown Modal */}
      {selectedResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setSelectedResult(null)}
          />
          <div className="relative w-full max-w-md bg-white border border-[#e2ece5] rounded-2xl shadow-2xl overflow-hidden z-10 p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[#e2ece5] pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Submission #{selectedResult.id} Breakdown
                </h3>
                <p className="text-[11px] text-slate-500">
                  {selectedResult.user_email} • {selectedResult.correct_answers}
                  /{selectedResult.total_questions} (
                  {selectedResult.score_percentage}%)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResult(null)}
                className="text-slate-400 hover:text-slate-700 font-bold px-2 py-1"
              >
                ✕
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2">
              {selectedResult.answers.map((ans, i) => (
                <div
                  key={`${ans.question_id}-${i}`}
                  className={`flex items-center justify-between p-2.5 rounded-lg border ${
                    ans.is_correct
                      ? "bg-[#ecfdf5]/70 border-[#a7f3d0]"
                      : "bg-rose-50/70 border-rose-200"
                  }`}
                >
                  <span className="font-mono font-semibold text-slate-800">
                    Question #{ans.question_id}
                  </span>
                  <div className="flex items-center gap-2 font-mono">
                    <span>Selected: {ans.selected_option}</span>
                    {ans.correct_option && (
                      <span className="text-slate-500">
                        (Correct: {ans.correct_option})
                      </span>
                    )}
                    {ans.is_correct ? (
                      <CheckCircle2 size={14} className="text-[#2e7d5b]" />
                    ) : (
                      <XCircle size={14} className="text-rose-600" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
