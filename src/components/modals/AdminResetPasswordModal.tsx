"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Mail,
  Lock,
  KeyRound,
  X,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Eye,
  EyeOff,
  ShieldAlert,
  RotateCcw,
  Check,
} from "lucide-react";
import { validatePasswordPolicy } from "@/lib/security";

interface AdminResetPasswordModalProps {
  isOpen: boolean;
  initialEmail?: string;
  onClose: () => void;
  onSuccess: (email: string) => void;
}

type ResetStep = "EMAIL" | "OTP" | "NEW_PASSWORD" | "SUCCESS";

export default function AdminResetPasswordModal({
  isOpen,
  initialEmail = "",
  onClose,
  onSuccess,
}: AdminResetPasswordModalProps) {
  const [step, setStep] = useState<ResetStep>("EMAIL");
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  const emailInputRef = useRef<HTMLInputElement>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setStep("EMAIL");
      setEmail(initialEmail || "");
      setOtp("");
      setResetToken(null);
      setRemainingAttempts(null);
      setNewPassword("");
      setConfirmPassword("");
      setError(null);
      setLoading(false);
      setResendCooldown(0);
      setTimeout(() => {
        emailInputRef.current?.focus();
      }, 100);
    }
  }, [isOpen, initialEmail]);

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  if (!isOpen) return null;

  // Real-time password policy validation
  const passwordPolicy = validatePasswordPolicy(newPassword);

  // Step 1: Request OTP
  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!email.trim()) {
      setError("Please enter your administrator email address.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/reset-password/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        setError(data.error || "Failed to send verification code.");
        if (data.retryAfter) {
          setResendCooldown(Number(data.retryAfter));
        }
        setLoading(false);
        return;
      }

      setStep("OTP");
      setOtp("");
      setRemainingAttempts(null);
      setResendCooldown(60);
      setTimeout(() => {
        otpInputRef.current?.focus();
      }, 100);
    } catch (err: any) {
      setError(err.message || "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Verify OTP
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = otp.trim();
    if (!cleanOtp || cleanOtp.length < 6) {
      setError("Please enter the complete 6-digit verification code.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/reset-password/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), otp: cleanOtp }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success || !data.resetToken) {
        setError(data.error || "Invalid or expired verification code.");
        if (data.remainingAttempts !== undefined) {
          setRemainingAttempts(data.remainingAttempts);
        }
        setLoading(false);
        return;
      }

      setResetToken(data.resetToken);
      setRemainingAttempts(null);
      setStep("NEW_PASSWORD");
      setTimeout(() => {
        passwordInputRef.current?.focus();
      }, 100);
    } catch (err: any) {
      setError(err.message || "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Step 3: Confirm Password Reset
  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!resetToken) {
      setError("Authorization session expired. Please verify your OTP code again.");
      setStep("OTP");
      return;
    }

    if (!passwordPolicy.valid) {
      setError(passwordPolicy.errors[0] || "Password does not meet security requirements.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match. Please verify.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/reset-password/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          resetToken,
          newPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        setError(data.error || "Failed to reset password.");
        setLoading(false);
        return;
      }

      setStep("SUCCESS");
    } catch (err: any) {
      setError(err.message || "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleFinish = () => {
    onSuccess(email.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
        role="presentation"
        onClick={() => {
          if (!loading) onClose();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !loading) onClose();
        }}
      />

      <div className="relative w-full max-w-md bg-white/95 backdrop-blur-2xl border border-[#e2ece5] rounded-2xl shadow-2xl overflow-hidden z-10">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e2ece5] bg-[#f8faf9]/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-center text-[#2e7d5b]">
              <KeyRound size={17} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Admin Password Recovery
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                OTP Verification Pipeline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {/* Step Progress Bar */}
        {step !== "SUCCESS" && (
          <div className="px-6 pt-3 pb-1 flex items-center gap-1.5">
            <div
              className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                step === "EMAIL" || step === "OTP" || step === "NEW_PASSWORD"
                  ? "bg-[#2e7d5b]"
                  : "bg-slate-200"
              }`}
            />
            <div
              className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                step === "OTP" || step === "NEW_PASSWORD"
                  ? "bg-[#2e7d5b]"
                  : "bg-slate-200"
              }`}
            />
            <div
              className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                step === "NEW_PASSWORD" ? "bg-[#2e7d5b]" : "bg-slate-200"
              }`}
            />
          </div>
        )}

        {/* Content Body */}
        <div className="p-6 space-y-4 text-xs">
          {/* Error Banner */}
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: EMAIL */}
          {step === "EMAIL" && (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div className="p-3 rounded-xl bg-[#ecfdf5]/80 border border-[#a7f3d0] text-[#166534] flex gap-2.5 items-start">
                <ShieldAlert size={16} className="shrink-0 mt-0.5 text-[#2e7d5b]" />
                <p className="text-[11px] leading-relaxed">
                  Password self-reset is strictly restricted to{" "}
                  <strong>Administrator accounts</strong>. An OTP will be dispatched to your registered admin email via Nodemailer.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Administrator Email Address
                </label>
                <div className="relative flex items-center">
                  <Mail
                    size={14}
                    className="absolute left-3 text-slate-400 pointer-events-none"
                  />
                  <input
                    ref={emailInputRef}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@gmail.com"
                    required
                    disabled={loading}
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-xs focus:outline-none focus:border-[#2e7d5b] focus:ring-1 focus:ring-[#2e7d5b] transition-colors font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || !email.trim()}
                  className="btn-primary py-2 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Sending OTP...</span>
                    </>
                  ) : (
                    <>
                      <span>Send Verification Code</span>
                      <ArrowRight size={13} />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: OTP VERIFICATION */}
          {step === "OTP" && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="text-center space-y-1 py-1">
                <p className="text-slate-600 text-xs">
                  We sent a 6-digit verification code to:
                </p>
                <p className="font-mono font-bold text-slate-800 text-xs">
                  {email}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 text-center">
                  Enter 6-Digit Verification Code (OTP)
                </label>
                <input
                  ref={otpInputRef}
                  type="text"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                  required
                  disabled={loading}
                  className="w-full py-3 text-center tracking-[10px] text-lg font-mono font-extrabold rounded-lg bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[#2e7d5b] focus:ring-2 focus:ring-[#2e7d5b]/20 transition-all"
                />
              </div>

              {remainingAttempts !== null && remainingAttempts > 0 && (
                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center gap-1.5">
                  <AlertTriangle size={13} className="shrink-0 text-amber-600" />
                  <span>
                    <strong>{remainingAttempts}</strong> attempt
                    {remainingAttempts === 1 ? "" : "s"} remaining before the code is permanently burned.
                  </span>
                </div>
              )}

              {/* Resend OTP Section */}
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setStep("EMAIL")}
                  disabled={loading}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800"
                >
                  <ArrowLeft size={12} />
                  <span>Change email</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRequestOtp()}
                  disabled={loading || resendCooldown > 0}
                  className="inline-flex items-center gap-1 text-[11px] text-[#2e7d5b] hover:text-[#246648] font-semibold disabled:opacity-40 disabled:pointer-events-none"
                >
                  <RotateCcw size={11} className={loading ? "animate-spin" : ""} />
                  <span>
                    {resendCooldown > 0
                      ? `Resend in ${resendCooldown}s`
                      : "Resend Code"}
                  </span>
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || otp.trim().length < 6}
                  className="btn-primary py-2 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <span>Verify Code</span>
                      <ArrowRight size={13} />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: NEW PASSWORD */}
          {step === "NEW_PASSWORD" && (
            <form onSubmit={handleConfirmReset} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  New Admin Password
                </label>
                <div className="relative flex items-center">
                  <Lock
                    size={14}
                    className="absolute left-3 text-slate-400 pointer-events-none"
                  />
                  <input
                    ref={passwordInputRef}
                    type={showNewPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    required
                    disabled={loading}
                    className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-xs focus:outline-none focus:border-[#2e7d5b] focus:ring-1 focus:ring-[#2e7d5b] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    tabIndex={-1}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                  >
                    {showNewPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Confirm New Password
                </label>
                <div className="relative flex items-center">
                  <Lock
                    size={14}
                    className="absolute left-3 text-slate-400 pointer-events-none"
                  />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    required
                    disabled={loading}
                    className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-white border border-slate-300 text-slate-900 text-xs focus:outline-none focus:border-[#2e7d5b] focus:ring-1 focus:ring-[#2e7d5b] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    tabIndex={-1}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                  >
                    {showConfirmPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              {/* Real-time Strong Password Requirements Checklist */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-[11px]">
                <p className="font-semibold text-slate-700 mb-1">
                  Password Requirements:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-slate-600">
                  <div
                    className={`flex items-center gap-1.5 ${
                      passwordPolicy.checks.minLength
                        ? "text-emerald-700 font-medium"
                        : "text-slate-500"
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${
                        passwordPolicy.checks.minLength
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-400"
                      }`}
                    >
                      ✓
                    </span>
                    <span>8+ characters</span>
                  </div>

                  <div
                    className={`flex items-center gap-1.5 ${
                      passwordPolicy.checks.hasUppercase &&
                      passwordPolicy.checks.hasLowercase
                        ? "text-emerald-700 font-medium"
                        : "text-slate-500"
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${
                        passwordPolicy.checks.hasUppercase &&
                        passwordPolicy.checks.hasLowercase
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-400"
                      }`}
                    >
                      ✓
                    </span>
                    <span>Upper & lowercase</span>
                  </div>

                  <div
                    className={`flex items-center gap-1.5 ${
                      passwordPolicy.checks.hasNumber
                        ? "text-emerald-700 font-medium"
                        : "text-slate-500"
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${
                        passwordPolicy.checks.hasNumber
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-400"
                      }`}
                    >
                      ✓
                    </span>
                    <span>At least 1 number</span>
                  </div>

                  <div
                    className={`flex items-center gap-1.5 ${
                      passwordPolicy.checks.hasSpecialChar
                        ? "text-emerald-700 font-medium"
                        : "text-slate-500"
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[9px] ${
                        passwordPolicy.checks.hasSpecialChar
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-400"
                      }`}
                    >
                      ✓
                    </span>
                    <span>Special character</span>
                  </div>
                </div>
              </div>

              {confirmPassword && newPassword !== confirmPassword && (
                <p className="text-[11px] text-rose-600 font-medium">
                  Passwords do not match.
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setStep("OTP")}
                  disabled={loading}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={
                    loading ||
                    !passwordPolicy.valid ||
                    !confirmPassword ||
                    newPassword !== confirmPassword
                  }
                  className="btn-primary py-2 px-4 rounded-lg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Updating Password...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={13} />
                      <span>Reset Password</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: SUCCESS */}
          {step === "SUCCESS" && (
            <div className="text-center py-4 space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#ecfdf5] border-2 border-[#a7f3d0] flex items-center justify-center text-[#2e7d5b] mx-auto shadow-sm">
                <CheckCircle2 size={32} />
              </div>

              <div className="space-y-1">
                <h4 className="text-sm font-bold text-slate-900">
                  Password Reset Complete!
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed max-w-xs mx-auto">
                  Your administrator password has been successfully updated. You can now sign in with your new credentials.
                </p>
              </div>

              <button
                type="button"
                onClick={handleFinish}
                className="btn-primary w-full py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 mt-2"
              >
                <span>Proceed to Sign In</span>
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
