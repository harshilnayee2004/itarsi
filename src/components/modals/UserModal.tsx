"use client";

import React, { useState, useEffect } from "react";
import { User, UserModulePermissions } from "@/types";
import { buildPermissionsMap, MODULE_CATALOG } from "@/lib/constants";
import { resolveUserPermissions } from "@/lib/db/utils";
import { X, Loader2, ShieldCheck } from "lucide-react";

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    user: Partial<User>,
  ) => Promise<{ success: boolean; error?: string } | boolean | void> | void;
  userToEdit?: User | null;
}

const DEFAULT_PERMISSIONS: UserModulePermissions = buildPermissionsMap(true);
const ALL_ENABLED_PERMISSIONS: UserModulePermissions = buildPermissionsMap(true);
const ALL_DISABLED_PERMISSIONS: UserModulePermissions = buildPermissionsMap(false);

export default function UserModal({
  isOpen,
  onClose,
  onSave,
  userToEdit,
}: UserModalProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [division, setDivision] = useState("");
  const [designation, setDesignation] = useState("");
  const [role, setRole] = useState<"admin" | "crew" | "user">("crew");
  const [status, setStatus] = useState(true);
  const [permissions, setPermissions] =
    useState<UserModulePermissions>(DEFAULT_PERMISSIONS);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (userToEdit) {
      setEmail(userToEdit.email);
      setPassword("");
      setName(userToEdit.name || "");
      setDivision(userToEdit.division || "");
      setDesignation(userToEdit.designation || "");
      setRole(userToEdit.role || "crew");
      setStatus(userToEdit.status);
      setPermissions(resolveUserPermissions(userToEdit, true));
    } else {
      setEmail("");
      setPassword("");
      setName("");
      setDivision("");
      setDesignation("");
      setRole("crew");
      setStatus(true);
      setPermissions(DEFAULT_PERMISSIONS);
    }
    setError(null);
    setLoading(false);
  }, [userToEdit, isOpen]);

  if (!isOpen) return null;

  const toggleSubmodule = (
    subField: keyof UserModulePermissions,
    parentField: keyof UserModulePermissions,
  ) => {
    setPermissions((prev) => {
      const nextVal = !prev[subField];
      const updated = {
        ...prev,
        [subField]: nextVal,
      };
      // If enabling a submodule, also ensure parent module is enabled
      if (nextVal) {
        updated[parentField] = true;
      }
      return updated;
    });
  };

  const toggleModule = (modId: number) => {
    const mod = MODULE_CATALOG.find((m) => m.id === modId);
    if (!mod) return;
    const isCurrentlyChecked = !!permissions[mod.permissionField];

    setPermissions((prev) => {
      const updated = { ...prev };
      const nextChecked = !isCurrentlyChecked;
      updated[mod.permissionField] = nextChecked;

      // When disabling the parent module, also disable its submodules
      if (!nextChecked) {
        for (const sub of mod.submodules) {
          updated[sub.permissionField] = false;
        }
      }
      return updated;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (role === "admin" && !emailRegex.test(cleanEmail)) {
      setError("Please enter a valid email address for admin (e.g. name@example.com).");
      return;
    }

    if (role !== "admin" && !cleanEmail) {
      setError("Crew ID is required.");
      return;
    }

    if (!userToEdit && !password) {
      setError("Password is required for creating a new user.");
      return;
    }

    const payload: Partial<User> = {
      email: role === "admin" ? cleanEmail.toLowerCase() : cleanEmail,
      role: role === "admin" ? "admin" : "crew",
      status,
      name: role === "admin" ? null : name.trim() || null,
      division: role === "admin" ? null : division || null,
      designation: role === "admin" ? null : designation || null,
      ...(role === "admin" ? ALL_ENABLED_PERMISSIONS : permissions),
    };

    if (password) {
      payload.password = password;
    }

    setLoading(true);
    try {
      const res = await onSave(payload);
      if (res && typeof res === "object" && res.success === false) {
        setError(res.error || "Failed to save user. Please try again.");
      } else {
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || "Failed to save user. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-[#e2ece5] overflow-hidden flex flex-col max-h-[92vh] transition-all">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e2ece5] bg-[#f8faf9] shrink-0">
          <div>
            <h2 className="text-sm font-bold text-slate-800">
              {userToEdit ? "Edit User Account" : "Create New User"}
            </h2>
            <p className="text-[11px] text-slate-500">
              {userToEdit
                ? `Updating details for #${userToEdit.id} (${userToEdit.email})`
                : "Set credentials, system role, and module permissions."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/50 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Body / Form */}
        <form
          onSubmit={handleSubmit}
          className="p-5 overflow-y-auto space-y-4 flex-1 text-xs"
        >
          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Email Address / Crew ID */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1 text-xs">
              {role === "admin" ? "Email Address" : "Crew ID"}{" "}
              <span className="text-rose-500">*</span>
            </label>
            <input
              type={role === "admin" ? "email" : "text"}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={role === "admin" ? "e.g. admin@railway.gov" : "e.g. LP10045"}
              className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] text-xs focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] focus:border-[#2e7d5b] transition-colors"
            />
          </div>

          {/* Additional fields for Crew */}
          {role !== "admin" && (
            <>
              <div>
                <label className="block text-slate-700 font-semibold mb-1 text-xs">
                  Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Harpreet Singh"
                  className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] text-xs focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] focus:border-[#2e7d5b] transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1 text-xs">
                    Headquarters
                  </label>
                  <select
                    value={division}
                    onChange={(e) => setDivision(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] text-xs bg-white focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] focus:border-[#2e7d5b] transition-colors cursor-pointer"
                  >
                    <option value="">Select Headquarters...</option>
                    <option value="Itarsi">Itarsi</option>
                    <option value="Bhopal">Bhopal</option>
                    <option value="Jabalpur">Jabalpur</option>
                    <option value="Kota">Kota</option>
                    <option value="Firozpur">Firozpur</option>
                    <option value="Ludhiana">Ludhiana</option>
                    <option value="Amritsar">Amritsar</option>
                    <option value="Jalandhar">Jalandhar</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1 text-xs">
                    Designation
                  </label>
                  <select
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] text-xs bg-white focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] focus:border-[#2e7d5b] transition-colors cursor-pointer"
                  >
                    <option value="">Select Designation...</option>
                    <option value="Loco Pilot (Goods)">Loco Pilot (Goods)</option>
                    <option value="Loco Pilot (Passenger)">Loco Pilot (Passenger)</option>
                    <option value="Loco Pilot (Mail/Express)">Loco Pilot (Mail/Express)</option>
                    <option value="Loco Pilot (Shunting)">Loco Pilot (Shunting)</option>
                    <option value="Assistant Loco Pilot">Assistant Loco Pilot</option>
                    <option value="Senior Assistant Loco Pilot">Senior Assistant Loco Pilot</option>
                    <option value="Chief Loco Inspector">Chief Loco Inspector</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {/* Password */}
          <div>
            <label className="block text-slate-700 font-semibold mb-1 text-xs">
              {userToEdit ? "New Password (optional)" : "Password"}{" "}
              {!userToEdit && <span className="text-rose-500">*</span>}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                userToEdit
                  ? "Leave blank to keep existing password"
                  : "Enter user password"
              }
              className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] text-xs focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] focus:border-[#2e7d5b] transition-colors"
            />
          </div>

          {/* Role and Status Grid */}
          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-slate-700 font-semibold mb-1 text-xs">
                System Role
              </label>
              <select
                value={role}
                onChange={(e) =>
                  setRole(e.target.value as "admin" | "crew" | "user")
                }
                className="w-full px-3 py-2 rounded-lg border border-[#e2ece5] text-xs bg-white focus:outline-hidden focus:ring-1 focus:ring-[#2e7d5b] focus:border-[#2e7d5b] transition-colors cursor-pointer"
              >
                <option value="crew">Crew / Trainee</option>
                <option value="admin">Administrator</option>
              </select>
            </div>

            <div className="flex items-center gap-2 h-9 px-3 rounded-lg border border-[#e2ece5] bg-[#fafbfb]">
              <input
                type="checkbox"
                id="userStatusCheck"
                checked={status}
                onChange={(e) => setStatus(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#2e7d5b] focus:ring-0 cursor-pointer accent-[#2e7d5b]"
              />
              <label
                htmlFor="userStatusCheck"
                className="text-slate-700 font-medium cursor-pointer text-xs select-none"
              >
                Active Account
              </label>
            </div>
          </div>

          {/* Module Permissions Matrix */}
          <div className="pt-3 border-t border-[#e2ece5]">
            {role === "admin" ? (
              <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200/80 flex items-center gap-2.5 text-purple-800">
                <ShieldCheck size={18} className="text-purple-600 shrink-0" />
                <span className="text-[11px] font-medium leading-relaxed">
                  Administrator role has full unrestricted access to all modules
                  by default.
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-700 font-bold text-[11px] uppercase tracking-wider">
                    Module Assignment
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPermissions(ALL_ENABLED_PERMISSIONS)}
                      className="text-[10px] text-[#2e7d5b] hover:underline font-medium px-1"
                    >
                      All On
                    </button>
                    <span className="text-slate-300 text-[10px]">|</span>
                    <button
                      type="button"
                      onClick={() => setPermissions(ALL_DISABLED_PERMISSIONS)}
                      className="text-[10px] text-slate-500 hover:underline font-medium px-1"
                    >
                      All Off
                    </button>
                  </div>
                </div>

                {/* Separated Expandable Modules List */}
                <div className="border border-[#e2ece5] rounded-xl overflow-hidden bg-white divide-y divide-slate-100 max-h-[270px] overflow-y-auto shadow-2xs">
                  {MODULE_CATALOG.map((mod) => {
                    const isChecked = !!permissions[mod.permissionField];
                    const activeSubCount = mod.submodules.filter(
                      (sub) => !!permissions[sub.permissionField],
                    ).length;

                    return (
                      <div
                        key={mod.id}
                        className={`transition-colors ${isChecked ? "bg-[#f8fbf9]/70" : "bg-white"
                          }`}
                      >
                        {/* Parent Module Checkbox Row */}
                        <div className="flex items-center justify-between px-3.5 py-2.5 hover:bg-slate-50/80 transition-colors">
                          <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs flex-1 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleModule(mod.id)}
                              className="w-4 h-4 rounded border-slate-300 text-[#2e7d5b] focus:ring-0 cursor-pointer accent-[#2e7d5b] shrink-0"
                            />
                            <span
                              className={`truncate ${isChecked
                                ? "text-slate-900 font-semibold"
                                : "text-slate-600 font-medium"
                                }`}
                            >
                              {mod.name}
                            </span>
                          </label>
                          {isChecked && (
                            <span className="text-[10px] text-slate-400 font-mono shrink-0 pl-2">
                              {activeSubCount === 0
                                ? "Module only"
                                : `${activeSubCount}/${mod.submodules.length} submodules`}
                            </span>
                          )}
                        </div>

                        {/* Submodules: visible when parent is checked */}
                        {isChecked && (
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pl-10 pr-4 pb-2.5 pt-1 bg-[#fafdfb] border-t border-slate-100/90 text-[11px]">
                            {mod.submodules.map((sub) => {
                              const isSubActive =
                                !!permissions[sub.permissionField];
                              return (
                                <label
                                  key={sub.id}
                                  className="flex items-center gap-2 cursor-pointer hover:text-slate-900 select-none py-0.5"
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSubActive}
                                    onChange={() =>
                                      toggleSubmodule(
                                        sub.permissionField,
                                        mod.permissionField,
                                      )
                                    }
                                    className="w-3.5 h-3.5 rounded border-slate-300 text-[#2e7d5b] focus:ring-0 cursor-pointer accent-[#2e7d5b]"
                                  />
                                  <span
                                    className={
                                      isSubActive
                                        ? "text-slate-900 font-medium"
                                        : "text-slate-500"
                                    }
                                  >
                                    {sub.name}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#e2ece5] shrink-0">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary flex items-center gap-1 px-4 py-1.5 text-xs font-semibold"
            >
              {loading && <Loader2 size={12} className="animate-spin" />}
              <span>{userToEdit ? "Save Changes" : "Create User"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
