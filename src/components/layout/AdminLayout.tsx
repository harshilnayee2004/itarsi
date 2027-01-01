"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { ENABLE_EQUIPMENT_CATALOG_PAGE } from "@/lib/features";
import { useAppStore } from "@/lib/store";
import {
  LayoutDashboard,
  Users,
  Timer,
  ClipboardList,
  Boxes,
  LogOut,
  Menu,
  X,
  ChevronDown,
  User as UserIcon,
} from "lucide-react";

interface AdminLayoutProps {
  children: React.ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, loading: authLoading, logout, switchUser } = useAppStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const navItems = [
    { label: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
    { label: "Users", href: "/admin/users", icon: Users },
    { label: "Attempts", href: "/admin/attempts", icon: Timer },
    { label: "Questionnaire", href: "/admin/questionnaire", icon: ClipboardList },
    ...(ENABLE_EQUIPMENT_CATALOG_PAGE
      ? [{ label: "Equipment Catalog", href: "/admin/equipment-catalog", icon: Boxes }]
      : []),
  ];

  const handleLogout = async () => {
    try {
      await logout();
      router.replace("/login");
    } catch (e) {
      console.error("Logout error:", e);
      router.replace("/login");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-slate-900">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex flex-1 min-h-screen">
        {/* Sidebar */}
        <aside
          className={`fixed lg:sticky top-0 h-screen w-60 bg-white/85 backdrop-blur-xl border-r border-[#e2ece5]/80 p-4 flex flex-col z-50 transition-transform duration-200 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          }`}
        >
          {/* Brand Header */}
          <div className="flex items-center justify-between pb-4 border-b border-[#e2ece5]/70">
            <Link
              href="/admin/dashboard"
              className="flex items-center gap-3 text-slate-900 no-underline"
            >
              <div className="flex items-center justify-center shrink-0">
                <Image
                  src="/img/logo.png"
                  alt="MIPL Logo"
                  width={40}
                  height={40}
                  className="w-10 h-10 object-contain"
                  priority
                />
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-sm tracking-tight text-slate-900">
                  Itarsi VR
                </span>
                <span className="text-[10px] text-[#2e7d5b] font-mono font-semibold">
                  ADMIN
                </span>
              </div>
            </Link>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1 rounded text-slate-400 hover:text-slate-700"
              aria-label="Close sidebar"
            >
              <X size={18} />
            </button>
          </div>

          {/* Navigation Items */}
          <nav className="flex-1 py-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-[#ecfdf5]/90 text-[#2e7d5b] border border-[#a7f3d0] font-semibold shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-[#f0f9f4]/80"
                  }`}
                >
                  <Icon
                    size={16}
                    className={isActive ? "text-[#2e7d5b]" : "text-slate-400"}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* User Info & Logout */}
          <div className="pt-3 border-t border-[#e2ece5]/70 space-y-2">
            <div className="px-2.5 py-2 rounded-lg bg-white/80 backdrop-blur-md border border-[#e2ece5]/80">
              <p className="text-xs font-medium text-slate-800 truncate">
                {currentUser?.email || "admin"}
              </p>
              <p className="text-[10px] text-[#2e7d5b] font-mono font-medium">
                Administrator
              </p>
            </div>

            <button
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200/80 bg-white/75 hover:bg-red-50 text-slate-700 hover:text-red-600 text-xs transition-colors"
            >
              <LogOut size={13} />
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-xl border-b border-[#e2ece5]/80 px-4 sm:px-6 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-1.5 rounded bg-white/80 text-slate-700 hover:text-slate-900"
                aria-label="Open sidebar"
              >
                <Menu size={18} />
              </button>
              <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500">
                <span>Itarsi VR</span>
                <span>/</span>
                <span className="text-slate-800 font-medium capitalize">
                  {pathname.split("/").filter(Boolean).slice(-1)[0] ||
                    "Dashboard"}
                </span>
              </div>
            </div>

            {/* Profile Dropdown */}
            <div className="relative">
              <button
                onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                className="flex items-center gap-2 px-2.5 py-1 rounded-md bg-white/85 hover:bg-[#ecfdf5] border border-[#e2ece5]/80 text-slate-800 text-xs font-medium transition-colors shadow-2xs backdrop-blur-md"
              >
                <div className="w-5 h-5 rounded bg-[#ecfdf5] text-[#2e7d5b] border border-[#a7f3d0] flex items-center justify-center font-bold text-[10px]">
                  A
                </div>
                <span>Admin</span>
                <ChevronDown size={13} className="text-slate-500" />
              </button>

              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setProfileMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-48 bg-white/90 backdrop-blur-xl border border-[#e2ece5] rounded-lg shadow-lg p-1.5 z-50 text-xs">
                    <div className="px-2.5 py-2 border-b border-slate-100/80">
                      {authLoading && !currentUser ? (
                        <div className="h-3 w-32 bg-slate-200 rounded animate-pulse mb-1" />
                      ) : (
                        <p className="font-medium text-slate-900 truncate">
                          {currentUser?.email || "Admin"}
                        </p>
                      )}
                      <span className="text-[10px] text-[#2e7d5b] font-mono font-semibold">
                        ADMINISTRATOR
                      </span>
                    </div>
                    <button
                      onClick={() => {
                        switchUser("crew");
                        setProfileMenuOpen(false);
                        router.push("/user/dashboard");
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded text-slate-700 hover:text-slate-900 hover:bg-[#f0f9f4] transition-colors flex items-center gap-2 mt-1"
                    >
                      <UserIcon size={13} />
                      <span>Switch to Crew View</span>
                    </button>
                    <button
                      onClick={handleLogout}
                      className="w-full text-left px-2.5 py-1.5 rounded text-red-600 hover:bg-red-50 transition-colors flex items-center gap-2 mt-1"
                    >
                      <LogOut size={13} />
                      <span>Logout</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </header>

          {/* Page Body */}
          <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
            {children}
          </main>

          {/* Footer */}
          <footer className="mt-auto border-t border-[#e2ece5]/70 bg-white/60 backdrop-blur-xl px-6 py-3">
            <div className="max-w-7xl mx-auto flex items-center justify-between text-xs text-slate-500">
              <span>Itarsi VR Platform</span>
              <span>
                Powered by{" "}
                <a
                  href="https://miplsolns.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-slate-700 hover:text-[#2e7d5b] font-medium"
                >
                  Maharshi Industries Pvt. Ltd.
                </a>
              </span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
