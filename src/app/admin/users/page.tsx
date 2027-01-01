"use client";

import React, { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/layout/AdminLayout";
import UserModal from "@/components/modals/UserModal";
import DeleteModal from "@/components/modals/DeleteModal";
import { useAppStore } from "@/lib/store";
import { MODULE_CATALOG } from "@/lib/constants";
import { PaginationMeta, User } from "@/types";
import {
  UserPlus,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

const getPaginationPages = (current: number, total: number) => {
  if (total <= 3) return Array.from({ length: total }, (_, i) => i + 1);
  if (current === 1 || current === 2) return [1, 2, "...", total];
  if (current === total || current === total - 1) return [1, "...", total - 1, total];
  return [1, "...", current, "...", total];
};

function formatLastLogin(dateStr: string | null | undefined): string {
  if (!dateStr) return "Never";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "Never";
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return dateStr || "Never";
  }
}

export default function AdminUsersPage() {
  const { addUser, updateUser, deleteUser, loading: authLoading } = useAppStore();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);

  // Server-side Pagination (20 per page)
  const pageSize = 20;
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: pageSize,
    total: 0,
    total_pages: 1,
  });

  const loadUsers = useCallback(
    async (page: number) => {
      setLoading(true);
      setFetchError(null);
      try {
        const res = await fetch(`/api/users?page=${page}&limit=${pageSize}`, {
          credentials: "include",
          cache: "no-store",
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            data?.error || `Failed to load users (HTTP ${res.status})`,
          );
        }
        const items = Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data)
            ? data
            : [];
        setUsers(items);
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
        setFetchError(err?.message || "Failed to load user accounts.");
      } finally {
        setLoading(false);
      }
    },
    [pageSize],
  );

  useEffect(() => {
    if (authLoading) return;
    loadUsers(currentPage);
  }, [authLoading, currentPage, loadUsers]);

  const totalPages = Math.max(1, pagination.total_pages);
  const totalCount = pagination.total;
  const paginatedUsers = users;

  const handleOpenAdd = () => {
    setSelectedUser(null);
    setIsUserModalOpen(true);
  };

  const handleOpenEdit = (user: User) => {
    setSelectedUser(user);
    setIsUserModalOpen(true);
  };

  const handleOpenDelete = (user: User) => {
    setUserToDelete(user);
    setIsDeleteModalOpen(true);
  };

  const handleSaveUser = async (userData: Partial<User>) => {
    if (selectedUser) {
      const res = await updateUser(selectedUser.id, userData);
      if (res.success) await loadUsers(currentPage);
      return res;
    } else {
      const res = await addUser(userData as Omit<User, "id" | "last_login">);
      if (res.success) await loadUsers(currentPage);
      return res;
    }
  };

  const handleConfirmDelete = async () => {
    if (userToDelete) {
      const ok = await deleteUser(userToDelete.id);
      setUserToDelete(null);
      if (ok) {
        const nextPage =
          users.length === 1 && currentPage > 1 ? currentPage - 1 : currentPage;
        if (nextPage !== currentPage) {
          setCurrentPage(nextPage);
        } else {
          await loadUsers(nextPage);
        }
      }
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Users
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage user accounts and module permissions.
            </p>
          </div>

          <button
            onClick={handleOpenAdd}
            className="btn-primary flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold self-start sm:self-auto"
          >
            <UserPlus size={14} />
            <span>Add User</span>
          </button>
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
              onClick={() => loadUsers(currentPage)}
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
              All Users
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
                  <th>Crew ID / Email</th>
                  <th>Role</th>
                  <th>Module Access</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={`u-skel-${idx}`} className="animate-pulse">
                      <td><div className="h-3.5 w-8 bg-slate-200 rounded" /></td>
                      <td><div className="h-3.5 w-40 bg-slate-200 rounded" /></td>
                      <td><div className="h-5 w-14 bg-slate-100 rounded" /></td>
                      <td><div className="h-5 w-28 bg-slate-100 rounded" /></td>
                      <td><div className="h-3.5 w-14 bg-slate-100 rounded" /></td>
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
                    <td
                      colSpan={7}
                      className="text-center py-8 text-xs text-rose-600"
                    >
                      Unable to load users. Click Retry above to try again.
                    </td>
                  </tr>
                ) : paginatedUsers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="text-center py-8 text-xs text-slate-400"
                    >
                      No users registered.
                    </td>
                  </tr>
                ) : (
                  paginatedUsers.map((user) => {
                    const enabledModules = MODULE_CATALOG.filter(
                      (mod) =>
                        user[mod.permissionField] ??
                        mod.submodules.some((sub) => user[sub.permissionField]),
                    ).length;

                    const enabledSubmodules = MODULE_CATALOG.flatMap(
                      (mod) => mod.submodules,
                    ).filter((sub) => user[sub.permissionField]).length;

                    return (
                      <tr key={user.id}>
                        <td className="font-mono text-slate-400 text-xs">
                          #{user.id}
                        </td>
                        <td>
                          <div className="font-semibold text-slate-900">
                            {user.email}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-medium uppercase border ${user.role === "admin"
                              ? "bg-purple-50 text-purple-700 border-purple-200"
                              : "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                              }`}
                          >
                            {user.role}
                          </span>
                        </td>
                        <td>
                          {user.role === "admin" ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] font-mono font-medium text-purple-700 bg-purple-50 border border-purple-200">
                              Full Access (Admin)
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-medium border ${enabledModules > 0
                                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                                  : "bg-slate-100 text-slate-500 border-slate-200"
                                  }`}
                              >
                                {enabledModules} / 5 Modules
                              </span>
                              {enabledSubmodules > 0 ? (
                                <span className="text-[10px] text-slate-500 font-mono">
                                  ({enabledSubmodules} sub)
                                </span>
                              ) : enabledModules > 0 ? (
                                <span className="text-[10px] text-slate-400 font-mono italic">
                                  (0 sub)
                                </span>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td>
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-medium ${user.status ? "text-[#2e7d5b]" : "text-slate-400"
                              }`}
                          >
                            {user.status ? "Active" : "Inactive"}
                          </span>
                        </td>
                        <td
                          className="text-xs text-slate-600 font-medium"
                          suppressHydrationWarning
                        >
                          {formatLastLogin(user.last_login)}
                        </td>
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenEdit(user)}
                              className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200 transition-colors"
                              title="Edit User"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              onClick={() => handleOpenDelete(user)}
                              className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:text-rose-700 hover:bg-rose-100 transition-colors"
                              title="Delete User"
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

          {/* Footer & Pagination */}
          <div className="px-5 py-3 border-t border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between text-xs text-slate-500">
            <div>
              {loading
                ? "Loading users..."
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
                {getPaginationPages(currentPage, totalPages).map((item, idx) =>
                  item === "..." ? (
                    <span
                      key={`ellipsis-${idx}`}
                      className="px-1 text-slate-400 text-xs font-bold tracking-widest"
                    >
                      ...
                    </span>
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
        <UserModal
          isOpen={isUserModalOpen}
          onClose={() => setIsUserModalOpen(false)}
          onSave={handleSaveUser}
          userToEdit={selectedUser}
        />

        <DeleteModal
          isOpen={isDeleteModalOpen}
          title="Delete User"
          message="Are you sure you want to delete this user?"
          itemIdentifier={userToDelete?.email}
          onClose={() => setIsDeleteModalOpen(false)}
          onConfirm={handleConfirmDelete}
        />
      </div>
    </AdminLayout>
  );
}
