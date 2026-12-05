"use client";

import React, { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";
import AdminResetPasswordModal from "@/components/modals/AdminResetPasswordModal";
import { Mail, Lock, LogIn, CheckCircle2 } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAppStore();
  const [email, setEmail] = useState("admin@gmail.com");
  const [password, setPassword] = useState("admin");
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isResetOpen, setIsResetOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    const res = await login(email, password);
    setLoading(false);

    if (res.success && res.user) {
      if (res.user.role === "admin") {
        router.push("/admin/dashboard");
      } else {
        router.push("/user/dashboard");
      }
    } else {
      setError(res.error || "Invalid credentials.");
    }
  };

  const setDemoRole = (role: "admin" | "crew") => {
    if (role === "admin") {
      setEmail("admin@gmail.com");
      setPassword("admin");
    } else {
      setEmail("user@gmail.com");
      setPassword("user");
    }
    setError(null);
    setSuccessMessage(null);
  };

  const handleResetSuccess = (resetEmail: string) => {
    setEmail(resetEmail);
    setPassword("");
    setSuccessMessage(
      "Password has been reset successfully. Please sign in with your new password.",
    );
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-transparent">
      <div className="w-full max-w-sm">
        {/* Main Card */}
        <div className="rounded-2xl bg-white border border-[#e2ece5] p-6 sm:p-7 shadow-xl shadow-slate-200/50 space-y-5">
          {/* Header */}
          <div className="flex items-center gap-3.5 pb-4 border-b border-[#e2ece5]">
            <div className="flex items-center justify-center shrink-0">
              <Image
                src="/img/logo.png"
                alt="MIPL Logo"
                width={48}
                height={48}
                className="w-12 h-12 object-contain"
                priority
              />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 tracking-tight leading-tight">
                Itarsi VR
              </h1>
              <p className="text-[11px] text-[#2e7d5b] font-mono font-medium">
                Sign in to your account
              </p>
            </div>
          </div>

          {successMessage && (
            <div className="p-2.5 rounded-lg bg-[#ecfdf5] border border-[#a7f3d0] text-xs text-[#246648] font-medium flex items-center gap-2">
              <CheckCircle2 size={14} className="shrink-0 text-[#2e7d5b]" />
              <span>{successMessage}</span>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
              {error}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="block text-slate-700 font-medium mb-1">
                Email Address or Crew ID
              </label>
              <div className="relative flex items-center">
                <Mail
                  size={14}
                  className="absolute left-3 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com or LP10045"
                  required
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 text-xs focus:outline-none focus:border-[#2e7d5b] focus:ring-1 focus:ring-[#2e7d5b] transition-colors"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-slate-700 font-medium">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMessage(null);
                    setIsResetOpen(true);
                  }}
                  className="text-[11px] text-[#2e7d5b] hover:text-[#246648] hover:underline font-medium"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative flex items-center">
                <Lock
                  size={14}
                  className="absolute left-3 text-slate-400 pointer-events-none"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-900 text-xs focus:outline-none focus:border-[#2e7d5b] focus:ring-1 focus:ring-[#2e7d5b] transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-primary py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 mt-4"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <LogIn size={13} />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </form>

          {/* Demo Fill Buttons */}
          <div className="pt-3 border-t border-[#e2ece5]">
            <span className="text-[11px] text-slate-500 block mb-2 font-medium">
              Quick Fill Demo Credentials:
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDemoRole("admin")}
                className="py-1.5 px-2 rounded-lg bg-[#f8faf9] hover:bg-[#ecfdf5] hover:border-[#a7f3d0] border border-slate-200 text-[11px] text-slate-700 font-medium transition-colors"
              >
                Admin User
              </button>
              <button
                type="button"
                onClick={() => setDemoRole("crew")}
                className="py-1.5 px-2 rounded-lg bg-[#f8faf9] hover:bg-[#ecfdf5] hover:border-[#a7f3d0] border border-slate-200 text-[11px] text-slate-700 font-medium transition-colors"
              >
                Crew Member
              </button>
            </div>
          </div>
        </div>

        <div className="text-center mt-4">
          <p className="text-[11px] text-slate-400">
            &copy; {new Date().getFullYear()} Maharshi Industries Pvt. Ltd.
          </p>
        </div>
      </div>

      {/* Admin Password Reset Modal */}
      <AdminResetPasswordModal
        isOpen={isResetOpen}
        initialEmail={email}
        onClose={() => setIsResetOpen(false)}
        onSuccess={handleResetSuccess}
      />
    </div>
  );
}
