"use client";

import React, { useState, useEffect, useRef } from "react";
import { AlertTriangle, X, Lock, Eye, EyeOff, Loader2, ShieldAlert } from "lucide-react";
import { User } from "@/types";

interface DropAllAttemptsModalProps {
  isOpen: boolean;
  currentUser: User | null;
  totalAttempts: number;
  onClose: () => void;
  onConfirm: (password: string) => Promise<{ success: boolean; error?: string }>;
}

export default function DropAllAttemptsModal({
  isOpen,
  currentUser,
  totalAttempts,
  onClose,
  onConfirm,
}: DropAllAttemptsModalProps) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setPassword("");
      setShowPassword(false);
      setErrorMessage(null);
      setIsSubmitting(false);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMessage("Please enter your admin password.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await onConfirm(password);
    if (!result.success) {
      setErrorMessage(result.error || "Failed to drop attempts. Please verify your password.");
      setIsSubmitting(false);
    } else {
      setIsSubmitting(false);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
        role="presentation"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !isSubmitting) onClose();
        }}
      />

      <div className="relative w-full max-w-md bg-white/90 backdrop-blur-2xl border border-rose-200/80 rounded-2xl shadow-2xl overflow-hidden z-10">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-rose-100 bg-rose-50/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600">
              <ShieldAlert size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Drop All Attempts
                </h3>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
                  DEV ONLY
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Authorized administrator action required
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Warning Banner */}
          <div className="p-3 rounded-xl bg-rose-50/90 border border-rose-200 text-rose-800 flex gap-2.5 items-start">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-600" />
            <div className="space-y-1">
              <p className="font-semibold text-rose-900">
                Irreversible Data Deletion
              </p>
              <p className="text-[11px] text-rose-700 leading-relaxed">
                This will permanently delete{" "}
                <span className="font-bold underline">{totalAttempts} attempt record{totalAttempts === 1 ? "" : "s"}</span>{" "}
                and all corresponding evaluation logs from the database.
              </p>
            </div>
          </div>

          {/* Admin Info */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <span className="text-[11px] text-slate-500 font-medium block">
              Currently Logged In Administrator:
            </span>
            <div className="font-mono text-xs font-semibold text-slate-800">
              {currentUser?.email || "admin@miplsolns.com"}
            </div>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="p-2.5 rounded-lg bg-rose-100/90 border border-rose-300 text-rose-800 text-xs flex items-center gap-2">
              <AlertTriangle size={14} className="shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Password Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="admin-password-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Enter Admin Password to Confirm:
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Lock size={14} />
              </div>
              <input
                id="admin-password-input"
                ref={inputRef}
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Admin password"
                disabled={isSubmitting}
                className="w-full pl-9 pr-10 py-2 text-xs rounded-lg border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all bg-white font-mono"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/70">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !password.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-semibold text-xs transition-colors shadow-xs disabled:opacity-50 disabled:pointer-events-none"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Dropping Records...</span>
                </>
              ) : (
                <>
                  <ShieldAlert size={14} />
                  <span>Confirm & Drop All</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
