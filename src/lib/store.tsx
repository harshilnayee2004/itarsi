"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { usePathname } from "next/navigation";
import {
  User,
  Attempt,
  DashboardCounts,
  AttemptStats7Days,
  UserDashboardStats,
} from "@/types";
import { MODULE_CATALOG } from "@/lib/constants";

interface ActionResult {
  success: boolean;
  error?: string;
}

interface AppStoreContextType {
  users: User[];
  attempts: Attempt[];
  currentUser: User | null;
  sessionUser: User | null;
  loading: boolean;
  error: string | null;
  login: (
    email: string,
    password: string,
  ) => Promise<{ success: boolean; user?: User; error?: string }>;
  logout: () => Promise<void>;
  switchUser: (role: "admin" | "crew" | "user") => void;
  addUser: (userData: Partial<User>) => Promise<ActionResult>;
  updateUser: (id: number, updates: Partial<User>) => Promise<ActionResult>;
  deleteUser: (id: number) => Promise<boolean>;
  deleteAttempt: (id: number) => Promise<boolean>;
  dropAllAttempts: (password: string) => Promise<ActionResult>;
  refreshData: () => Promise<void>;
  refreshAuth: () => Promise<User | null>;
  getDashboardCounts: () => DashboardCounts;
  get7DaysAttemptStats: () => AttemptStats7Days;
  getUserDashboardStats: (userId?: number) => UserDashboardStats;
}

const AppStoreContext = createContext<AppStoreContextType | undefined>(
  undefined,
);

function hasSessionRoleCookieHint(): boolean {
  if (typeof document === "undefined") return false;
  return /(?:^|;\s*)user_role=/.test(document.cookie || "");
}

function buildEmpty7DayLabels(): string[] {
  const labels: string[] = [];
  const today = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    labels.push(
      d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    );
  }
  return labels;
}

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [users, setUsers] = useState<User[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [sessionUser, setSessionUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchUsers = useCallback(async (): Promise<User[] | null> => {
    try {
      const res = await fetch("/api/users", {
        credentials: "include",
        cache: "no-store",
      });
      if (res.ok) {
        const data: User[] = await res.json();
        setUsers(data);
        return data;
      }
    } catch (err) {
      console.error("Failed to fetch users from database API:", err);
    }
    return null;
  }, []);

  const fetchAttempts = useCallback(async (): Promise<Attempt[] | null> => {
    try {
      const res = await fetch("/api/attempts", {
        credentials: "include",
        cache: "no-store",
      });
      if (res.ok) {
        const data: Attempt[] = await res.json();
        setAttempts(data);
        return data;
      }
    } catch (err) {
      console.error("Failed to fetch attempts from database API:", err);
    }
    return null;
  }, []);

  const refreshData = useCallback(async () => {
    await Promise.all([fetchUsers(), fetchAttempts()]);
  }, [fetchUsers, fetchAttempts]);

  const refreshAuth = useCallback(async (): Promise<User | null> => {
    try {
      setError(null);
      const meRes = await fetch("/api/auth/me?optional=1", {
        credentials: "include",
        cache: "no-store",
      });
      if (!meRes.ok) {
        setSessionUser(null);
        setCurrentUser(null);
        return null;
      }
      const meData = await meRes.json();
      if (meData.authenticated && meData.user) {
        setSessionUser(meData.user);
        setCurrentUser(meData.user);
        return meData.user as User;
      }
      setSessionUser(null);
      setCurrentUser(null);
      return null;
    } catch (err: any) {
      console.error("Failed to verify current session:", err);
      setError(err?.message || "Failed to verify session");
      setSessionUser(null);
      setCurrentUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      // On /login with no user_role hint cookie, skip network auth round-trip
      if (pathname === "/login" && !hasSessionRoleCookieHint()) {
        if (isMounted) {
          setSessionUser(null);
          setCurrentUser(null);
          setLoading(false);
        }
        return;
      }

      if (isMounted) setLoading(true);
      await refreshAuth();
      if (isMounted) setLoading(false);
    }

    initAuth();
    return () => {
      isMounted = false;
    };
    // Run once on initial mount so client navigations never stall on redundant auth checks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshAuth]);

  const login = async (
    email: string,
    password: string,
  ): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      setError(null);
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.user) {
        setSessionUser(data.user);
        setCurrentUser(data.user);
        setLoading(false);
        return { success: true, user: data.user };
      }
      return {
        success: false,
        error:
          data.error ||
          "Authentication failed. Please check your credentials.",
      };
    } catch (err: any) {
      console.error("Login fetch error:", err);
      return {
        success: false,
        error: "Network error during login. Please try again.",
      };
    }
  };

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } catch (err) {
      console.error("Logout fetch error:", err);
    } finally {
      setSessionUser(null);
      setCurrentUser(null);
      setUsers([]);
      setAttempts([]);
    }
  };

  const switchUser = (role: "admin" | "crew" | "user") => {
    const activeBase = sessionUser || currentUser;
    if (!activeBase) return;
    // Security: never allow non-admin sessions to elevate to admin view
    if (activeBase.role !== "admin" && role === "admin") {
      return;
    }
    if (role === "admin") {
      setCurrentUser(sessionUser || activeBase);
    } else {
      setCurrentUser({
        ...activeBase,
        role: "crew",
      });
    }
  };

  const addUser = async (userData: Partial<User>): Promise<ActionResult> => {
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(userData),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setUsers((prev) =>
          prev.length > 0 ? [...prev, data as User] : prev,
        );
        return { success: true };
      }
      return {
        success: false,
        error: data.error || "Failed to create user.",
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Network error creating user.",
      };
    }
  };

  const updateUser = async (
    id: number,
    updates: Partial<User>,
  ): Promise<ActionResult> => {
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const updated = data as User;
        setUsers((prev) => prev.map((u) => (u.id === id ? updated : u)));
        if (currentUser?.id === id) setCurrentUser(updated);
        if (sessionUser?.id === id) setSessionUser(updated);
        return { success: true };
      }
      return {
        success: false,
        error: data.error || "Failed to update user.",
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Network error updating user.",
      };
    }
  };

  const deleteUser = async (id: number): Promise<boolean> => {
    try {
      const res = await fetch(`/api/users/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setUsers((prev) => prev.filter((u) => u.id !== id));
        return true;
      }
    } catch (err) {
      console.error("Failed to delete user:", err);
    }
    return false;
  };

  const deleteAttempt = async (id: number): Promise<boolean> => {
    try {
      const res = await fetch(`/api/attempts/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setAttempts((prev) => prev.filter((a) => a.id !== id));
        return true;
      }
    } catch (err) {
      console.error("Failed to delete attempt:", err);
    }
    return false;
  };

  const dropAllAttempts = async (password: string): Promise<ActionResult> => {
    try {
      const res = await fetch("/api/attempts", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          password,
          email: (sessionUser || currentUser)?.email,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setAttempts([]);
        return { success: true };
      }
      return {
        success: false,
        error: data.error || "Failed to drop attempt records.",
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Network error dropping attempts.",
      };
    }
  };

  const getDashboardCounts = useCallback((): DashboardCounts => {
    return {
      users: users.length,
      attempts: attempts.length,
      registered_users: users,
    };
  }, [users, attempts]);

  const get7DaysAttemptStats = useCallback((): AttemptStats7Days => {
    const labels = buildEmpty7DayLabels();
    const counts = new Array(7).fill(0);
    const today = new Date();
    const dayMap = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      dayMap.set(d.toDateString(), 6 - i);
    }
    for (const a of attempts) {
      if (!a.started_at) continue;
      const d = new Date(a.started_at);
      if (Number.isNaN(d.getTime())) continue;
      const idx = dayMap.get(d.toDateString());
      if (idx !== undefined) counts[idx] += 1;
    }
    return {
      labels,
      counts,
      recent_attempts: attempts.slice(0, 5),
    };
  }, [attempts]);

  const getUserDashboardStats = useCallback(
    (userId?: number): UserDashboardStats => {
      const targetId = userId ?? currentUser?.id;
      const filtered = targetId
        ? attempts.filter((a) => a.user_id === targetId)
        : [];
      const labels = buildEmpty7DayLabels();
      const today = new Date();
      const dayMap = new Map<string, number>();
      for (let i = 6; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(today.getDate() - i);
        dayMap.set(d.toDateString(), 6 - i);
      }

      const modules_data = MODULE_CATALOG.map((m) => ({
        module_id: m.id,
        module_name: m.name,
        total_attempts: 0,
        daily_attempt_counts: new Array(7).fill(0),
      }));

      let total_successful = 0;
      let total_failed = 0;

      for (const a of filtered) {
        const statusStr = (a.attempt_status || "").toLowerCase();
        const resStr = (a.assessment_result || a.result || "").toUpperCase();
        const isRunning =
          statusStr === "running" ||
          statusStr === "attempting" ||
          resStr === "IN PROGRESS" ||
          resStr === "IN_PROGRESS";
        if (!isRunning) {
          if (resStr === "PASS" || resStr === "PASSED") {
            total_successful += 1;
          } else {
            total_failed += 1;
          }
        }
        const modBucket = modules_data.find((m) => m.module_id === a.module_id);
        if (modBucket && a.started_at) {
          const d = new Date(a.started_at);
          const idx = dayMap.get(d.toDateString());
          if (idx !== undefined) {
            modBucket.total_attempts += 1;
            modBucket.daily_attempt_counts[idx] += 1;
          }
        }
      }

      return {
        labels,
        modules_data,
        total_attempts: filtered.length,
        total_successful,
        total_failed,
        recent_attempts: filtered,
      };
    },
    [attempts, currentUser?.id],
  );

  return (
    <AppStoreContext.Provider
      value={{
        users,
        attempts,
        currentUser,
        sessionUser,
        loading,
        error,
        login,
        logout,
        switchUser,
        addUser,
        updateUser,
        deleteUser,
        deleteAttempt,
        dropAllAttempts,
        refreshData,
        refreshAuth,
        getDashboardCounts,
        get7DaysAttemptStats,
        getUserDashboardStats,
      }}
    >
      {children}
    </AppStoreContext.Provider>
  );
}

export function useAppStore() {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore must be used within an AppStoreProvider");
  }
  return ctx;
}
