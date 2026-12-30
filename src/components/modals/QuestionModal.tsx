"use client";

import {
  CheckCircle2,
  ClipboardPaste,
  Eraser,
  HelpCircle,
  Loader2,
  X,
} from "lucide-react";
import type React from "react";
import { useEffect, useState } from "react";
import { MODULE_CATALOG } from "@/lib/constants";
import type { Question, QuestionLanguage, QuestionOptionKey } from "@/types";

interface QuestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: {
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: QuestionOptionKey;
    language: QuestionLanguage;
    module_id: number | null;
    submodule_id: string | null;
    is_active: boolean;
  }) => Promise<{ success: boolean; error?: string }>;
  questionToEdit?: Question | null;
}

const OPTION_KEYS: QuestionOptionKey[] = ["A", "B", "C", "D"];

interface FieldClipboardActionsProps {
  disabled?: boolean;
  onClear: () => void;
  onPaste: () => void;
  clearTitle: string;
  pasteTitle: string;
  compact?: boolean;
}

function FieldClipboardActions({
  disabled = false,
  onClear,
  onPaste,
  clearTitle,
  pasteTitle,
  compact = false,
}: FieldClipboardActionsProps) {
  const paddingClass = compact ? "px-2 py-0.5" : "px-2 py-1";

  return (
    <div className="shrink-0 flex items-center gap-1.5">
      <button
        type="button"
        onClick={onClear}
        disabled={disabled}
        className={`inline-flex items-center gap-1 ${paddingClass} rounded border border-[#e2ece5] bg-[#f8faf9] hover:bg-rose-50 hover:border-rose-200 text-[11px] font-medium text-slate-600 hover:text-rose-600 transition-colors disabled:opacity-45 disabled:cursor-not-allowed`}
        title={clearTitle}
      >
        <Eraser size={12} />
        <span>Clear</span>
      </button>
      <button
        type="button"
        onClick={onPaste}
        disabled={disabled}
        className={`inline-flex items-center gap-1 ${paddingClass} rounded border border-[#e2ece5] bg-[#f8faf9] hover:bg-[#ecfdf5] hover:border-[#a7f3d0] text-[11px] font-medium text-slate-600 hover:text-[#246648] transition-colors disabled:opacity-45 disabled:cursor-not-allowed`}
        title={pasteTitle}
      >
        <ClipboardPaste size={12} />
        <span>Paste</span>
      </button>
    </div>
  );
}

export default function QuestionModal({
  isOpen,
  onClose,
  onSave,
  questionToEdit,
}: QuestionModalProps) {
  const [questionText, setQuestionText] = useState("");
  const [options, setOptions] = useState<Record<QuestionOptionKey, string>>({
    A: "",
    B: "",
    C: "",
    D: "",
  });
  const [correctOption, setCorrectOption] = useState<QuestionOptionKey>("A");
  const [moduleId, setModuleId] = useState<string>("");
  const [submoduleId, setSubmoduleId] = useState<string>("");
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (questionToEdit) {
      setQuestionText(questionToEdit.question_text);
      setOptions({
        A: questionToEdit.option_a,
        B: questionToEdit.option_b,
        C: questionToEdit.option_c,
        D: questionToEdit.option_d,
      });
      setCorrectOption(questionToEdit.correct_option);
      setModuleId(
        questionToEdit.module_id !== null
          ? String(questionToEdit.module_id)
          : "",
      );
      setSubmoduleId(questionToEdit.submodule_id || "");
      setIsActive(questionToEdit.is_active);
    } else {
      setQuestionText("");
      setOptions({ A: "", B: "", C: "", D: "" });
      setCorrectOption("A");
      setModuleId("");
      setSubmoduleId("");
      setIsActive(true);
    }
    setError(null);
    setSaving(false);
  }, [isOpen, questionToEdit]);

  if (!isOpen) return null;

  const handlePaste = async (
    onPasteText: (text: string) => void,
  ): Promise<void> => {
    setError(null);
    try {
      if (!navigator.clipboard?.readText) {
        setError(
          "Clipboard paste is not supported in this browser. Please paste with Ctrl+V.",
        );
        return;
      }
      const text = await navigator.clipboard.readText();
      if (text) {
        onPasteText(text);
      }
    } catch {
      setError(
        "Unable to read clipboard. Please allow clipboard access or paste with Ctrl+V.",
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!questionText.trim()) {
      setError("Question text is required.");
      return;
    }

    for (const key of OPTION_KEYS) {
      if (!options[key].trim()) {
        setError(`Option ${key} cannot be empty.`);
        return;
      }
    }

    setSaving(true);
    const res = await onSave({
      question_text: questionText.trim(),
      option_a: options.A.trim(),
      option_b: options.B.trim(),
      option_c: options.C.trim(),
      option_d: options.D.trim(),
      correct_option: correctOption,
      language: questionToEdit?.language ?? "en",
      module_id: moduleId ? Number(moduleId) : null,
      submodule_id: moduleId && submoduleId ? submoduleId : null,
      is_active: isActive,
    });
    setSaving(false);

    if (res.success) {
      onClose();
    } else {
      setError(res.error || "Failed to save question.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        onClick={() => !saving && onClose()}
      />

      <div className="relative w-full max-w-lg bg-white border border-[#e2ece5] rounded-2xl shadow-2xl overflow-hidden z-10 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e2ece5] bg-[#f8faf9] shrink-0">
          <div className="flex items-center gap-2">
            <HelpCircle size={16} className="text-[#2e7d5b]" />
            <h3 className="text-sm font-bold text-slate-900">
              {questionToEdit
                ? `Edit Question #${questionToEdit.id}`
                : "Add New Question"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-5 space-y-4 overflow-y-auto text-xs"
        >
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {error}
            </div>
          )}

          {/* Question Text */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-slate-700 font-semibold">
                Question Text <span className="text-rose-500">*</span>
              </label>
              <FieldClipboardActions
                disabled={saving}
                onClear={() => {
                  setError(null);
                  setQuestionText("");
                }}
                onPaste={() => handlePaste((text) => setQuestionText(text))}
                clearTitle="Clear question text"
                pasteTitle="Paste question text from clipboard"
                compact
              />
            </div>
            <textarea
              rows={3}
              value={questionText}
              disabled
              placeholder="Click Paste to add question text..."
              className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] bg-slate-50/70 text-xs text-slate-900 leading-relaxed resize-y disabled:opacity-100 disabled:cursor-not-allowed"
            />
          </div>

          {/* 4 Options + Correct Answer Selector */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-slate-700 font-semibold">
                4 Options (Select 1 Correct Answer){" "}
                <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] font-mono text-[#2e7d5b] font-semibold">
                Correct: Option {correctOption}
              </span>
            </div>

            <div className="space-y-2">
              {OPTION_KEYS.map((key) => {
                const isSelected = correctOption === key;
                return (
                  <div
                    key={key}
                    className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${
                      isSelected
                        ? "bg-[#ecfdf5]/70 border-[#a7f3d0]"
                        : "bg-white border-[#e2ece5]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setCorrectOption(key)}
                      title={`Mark Option ${key} as correct`}
                      className={`shrink-0 flex items-center gap-1 px-2 py-1 rounded-md font-mono font-bold text-[11px] border transition-colors ${
                        isSelected
                          ? "bg-[#2e7d5b] text-white border-[#2e7d5b]"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:border-[#2e7d5b]/50"
                      }`}
                    >
                      {isSelected && <CheckCircle2 size={12} />}
                      <span>{key}</span>
                    </button>
                    <input
                      type="text"
                      value={options[key]}
                      disabled
                      placeholder={`Click Paste to add Option ${key}...`}
                      className="flex-1 bg-transparent px-2 py-1 text-xs text-slate-900 disabled:opacity-100 disabled:cursor-not-allowed"
                    />
                    <FieldClipboardActions
                      disabled={saving}
                      onClear={() => {
                        setError(null);
                        setOptions((prev) => ({
                          ...prev,
                          [key]: "",
                        }));
                      }}
                      onPaste={() =>
                        handlePaste((text) =>
                          setOptions((prev) => ({
                            ...prev,
                            [key]: text,
                          })),
                        )
                      }
                      clearTitle={`Clear Option ${key}`}
                      pasteTitle={`Paste Option ${key} from clipboard`}
                    />
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">
              Click the A, B, C, or D button on the left to mark the single
              correct answer.
            </p>
          </div>

          {/* Optional Module, Submodule & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Module Tag (Optional)
              </label>
              <select
                value={moduleId}
                onChange={(e) => {
                  setModuleId(e.target.value);
                  setSubmoduleId("");
                }}
                className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] text-xs bg-white focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] focus:border-[#2e7d5b]"
              >
                <option value="">General / All Modules</option>
                {MODULE_CATALOG.map((m) => (
                  <option key={m.id} value={m.id}>
                    Module {m.id}: {m.name}
                  </option>
                ))}
              </select>
            </div>

            {(() => {
              const selectedModule = MODULE_CATALOG.find(
                (m) => String(m.id) === moduleId,
              );
              const availableSubmodules = selectedModule?.submodules ?? [];
              if (availableSubmodules.length === 0) return null;
              return (
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    Submodule Tag (Optional)
                  </label>
                  <select
                    value={submoduleId}
                    onChange={(e) => setSubmoduleId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] text-xs bg-white focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] focus:border-[#2e7d5b]"
                  >
                    <option value="">All Submodules</option>
                    {availableSubmodules.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.id}: {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })()}

            <div className="flex flex-col justify-end">
              <label className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#e2ece5] bg-[#f8faf9] cursor-pointer">
                <span className="text-slate-700 font-semibold">
                  Active for VR
                </span>
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 accent-[#2e7d5b] rounded cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#e2ece5]">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60"
            >
              {saving && <Loader2 size={13} className="animate-spin" />}
              <span>{questionToEdit ? "Save Changes" : "Create Question"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
