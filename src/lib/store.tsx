"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import {
  User,
  Attempt,
  DashboardCounts,
  AttemptStats7Days,
  UserDashboardStats,
} from "@/types";
import { MODULE_CATALOG } from "./constants";

interface AppStoreContextType {
  currentUser: User | null;
  users: User[];
  attempts: Attempt[];
  loading: boolean;
  login: (
    email: string,
    password: string,
  ) => Promise<{ success: boolean; user?: User; error?: string }>;
  logout: () => Promise<void> | void;
  switchUser: (role: "admin" | "crew" | "user") => void;
  addUser: (
    userData: Omit<User, "id" | "last_login">,
  ) =>
    | Promise<{ success: boolean; error?: string }>
    | { success: boolean; error?: string };
  updateUser: (
    id: number,
    userData: Partial<User>,
  ) => Promise<boolean> | boolean;
  deleteUser: (id: number) => Promise<boolean> | boolean;
  deleteAttempt: (id: number) => Promise<boolean> | boolean;
  dropAllAttempts: (
    password: string,
  ) => Promise<{ success: boolean; error?: string }>;
  getAttemptById: (id: number) => Attempt | undefined;
  getDashboardCounts: () => DashboardCounts;
  get7DaysAttemptStats: () => AttemptStats7Days;
  getUserDashboardStats: (userId?: number) => UserDashboardStats;
  refreshData: () => Promise<void>;
}

const AppStoreContext = createContext<AppStoreContextType | null>(null);

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [users, setUsers] = useState<User[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch("/api/users");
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

  const fetchAttempts = useCallback(async () => {
    try {
      const res = await fetch("/api/attempts");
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

  useEffect(() => {
    let isMounted = true;

    async function init() {
      setLoading(true);
      const [fetchedUsers] = await Promise.all([fetchUsers(), fetchAttempts()]);

      if (!isMounted) return;

      const userList =
        fetchedUsers && fetchedUsers.length > 0 ? fetchedUsers : [];

      // Verify authenticated session from cookies via /api/auth/me
      try {
        const meRes = await fetch("/api/auth/me");
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData.authenticated && meData.user) {
            const matched = userList.find((u) => u.id === meData.user.id);
            setCurrentUser(matched || meData.user);
          } else {
            setCurrentUser(null);
          }
        } else {
          setCurrentUser(null);
        }
      } catch (e) {
        console.warn("Session check error during init:", e);
        setCurrentUser(null);
      }

      // Cleanup legacy localStorage session keys
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("bbs_current_user_real_v1");
        } catch { }
      }

      setLoading(false);
    }

    init();

    return () => {
      isMounted = false;
    };
  }, [fetchUsers, fetchAttempts]);

  const login = async (
    email: string,
    password: string,
  ): Promise<{ success: boolean; user?: User; error?: string }> => {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success && data.user) {
        const user: User = data.user;
        setCurrentUser(user);
        await fetchUsers();
        return { success: true, user };
      } else {
        return {
          success: false,
          error:
            data.error ||
            "Authentication failed. Please check your credentials.",
        };
      }
    } catch (err: any) {
      console.error("Login API error:", err);
      return {
        success: false,
        error: err.message || "Server connection error. Please try again.",
      };
    }
  };

  const logout = async (): Promise<void> => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (e) {
      console.warn("Logout API call error:", e);
    } finally {
      setCurrentUser(null);
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("bbs_current_user_real_v1");
        } catch { }
      }
    }
  };

  const switchUser = (role: "admin" | "crew" | "user") => {
    const target =
      users.find((u) => u.role === role) ||
      (role === "admin"
        ? users.find((u) => u.role === "admin") || users[0]
        : users.find((u) => u.role === "crew" || u.role === "user") ||
        users[1] ||
        users[0]);
    if (target) {
      setCurrentUser(target);
    }
  };

  const addUser = async (
    userData: Omit<User, "id" | "last_login">,
  ): Promise<{ success: boolean; error?: string }> => {

    const cleanEmail = (userData.email || "").trim().toLowerCase();
    const isAdmin = userData.role === "admin"

    if (isAdmin) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        return {
          success: false,
          error: "Please enter a valid email address (e.g. user@example.com)",
        };
      }
    }

    if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { success: false, error: `A user with this ${isAdmin ? "email" : "Crew ID"} already exists` };
    }

    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...userData,
          email: cleanEmail,
        }),
      });

      if (res.ok) {
        const createdUser: User = await res.json();
        setUsers((prev) => [
          createdUser,
          ...prev.filter((u) => u.id !== createdUser.id),
        ]);
        return { success: true };
      } else {
        const errData = await res.json().catch(() => ({}));
        return {
          success: false,
          error: errData.error || "Failed to create user in database",
        };
      }
    } catch (err: any) {
      console.error("Error creating user via API:", err);
      return {
        success: false,
        error: err.message || "Database connection error",
      };
    }
  };

  const updateUser = async (
    id: number,
    userData: Partial<User>,
  ): Promise<boolean> => {
    // Optimistic UI update
    setUsers((prev) =>
      prev.map((u) => (u.id === id ? { ...u, ...userData } : u)),
    );
    if (currentUser?.id === id) {
      const newCurr = { ...currentUser, ...userData };
      setCurrentUser(newCurr);
    }

    try {
      const res = await fetch(`/api/users/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userData),
      });
      if (res.ok) {
        const updated = await res.json();
        setUsers((prev) => prev.map((u) => (u.id === id ? updated : u)));
        return true;
      }
    } catch (err) {
      console.error("Error updating user via database API:", err);
    }
    return true;
  };

  const deleteUser = async (id: number): Promise<boolean> => {
    // Optimistic UI update
    setUsers((prev) => prev.filter((u) => u.id !== id));

    try {
      const res = await fetch(`/api/users/${id}`, {
        method: "DELETE",
      });
      return res.ok;
    } catch (err) {
      console.error("Error deleting user via database API:", err);
    }
    return true;
  };

  const deleteAttempt = async (id: number): Promise<boolean> => {
    // Optimistic UI update
    setAttempts((prev) => prev.filter((a) => a.id !== id));

    try {
      const res = await fetch(`/api/attempts/${id}`, {
        method: "DELETE",
      });
      return res.ok;
    } catch (err) {
      console.error("Error deleting attempt via database API:", err);
    }
    return true;
  };

  const dropAllAttempts = async (
    password: string,
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch("/api/attempts", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, email: currentUser?.email }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setAttempts([]);
        return { success: true };
      }
      return {
        success: false,
        error: data.error || "Failed to drop attempts",
      };
    } catch (err: any) {
      console.error("Error dropping all attempts via API:", err);
      return {
        success: false,
        error: err.message || "Failed to drop attempts",
      };
    }
  };

  const getAttemptById = (id: number) => {
    return attempts.find((a) => a.id === id);
  };

  const getDashboardCounts = (): DashboardCounts => {
    const nonAdminUsers = users.filter((u) => u.role !== "admin");
    return {
      users: nonAdminUsers.length,
      attempts: attempts.length,
      registered_users: nonAdminUsers,
    };
  };

  const get7DaysAttemptStats = (): AttemptStats7Days => {
    const labels: string[] = [];
    const counts: number[] = [];
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dayLabel = d.toLocaleDateString("en-US", {
        day: "2-digit",
        month: "short",
      });
      labels.push(dayLabel);

      const targetYear = d.getFullYear();
      const targetMonth = d.getMonth();
      const targetDate = d.getDate();

      const count = attempts.filter((a) => {
        const ts = a.started_at || a.timestamp || a.completed_at;
        if (!ts) return false;
        const aDate = new Date(ts);
        if (isNaN(aDate.getTime())) return false;
        return (
          aDate.getFullYear() === targetYear &&
          aDate.getMonth() === targetMonth &&
          aDate.getDate() === targetDate
        );
      }).length;
      counts.push(count);
    }

    const recent = [...attempts]
      .sort(
        (a, b) =>
          new Date(b.started_at || b.timestamp || 0).getTime() -
          new Date(a.started_at || a.timestamp || 0).getTime(),
      )
      .slice(0, 5);

    return {
      labels,
      counts,
      recent_attempts: recent,
    };
  };

  const getUserDashboardStats = (userId?: number): UserDashboardStats => {
    const targetUserId =
      userId ||
      currentUser?.id ||
      (users.find((u) => u.role !== "admin")?.id ?? 2);

    const userAttempts = attempts.filter((a) => {
      if (typeof a.user_id === "number" && a.user_id === targetUserId) {
        return true;
      }
      if (currentUser?.email && a.user_email) {
        return a.user_email.toLowerCase() === currentUser.email.toLowerCase();
      }
      return false;
    });

    const labels: string[] = [];
    const days: Date[] = [];
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      labels.push(
        d.toLocaleDateString("en-US", { day: "2-digit", month: "short" }),
      );
      days.push(d);
    }

    const modules_data = MODULE_CATALOG.map((mod) => {
      const modAttempts = userAttempts.filter((a) => a.module_id === mod.id);
      const daily_attempt_counts = days.map((targetDay) => {
        return modAttempts.filter((a) => {
          const ts = a.started_at || a.timestamp || a.completed_at;
          if (!ts) return false;
          const aDate = new Date(ts);
          if (isNaN(aDate.getTime())) return false;
          return (
            aDate.getFullYear() === targetDay.getFullYear() &&
            aDate.getMonth() === targetDay.getMonth() &&
            aDate.getDate() === targetDay.getDate()
          );
        }).length;
      });

      return {
        module_id: mod.id,
        module_name: mod.name,
        total_attempts: modAttempts.length,
        daily_attempt_counts,
      };
    });

    let total_successful = 0;
    let total_failed = 0;

    userAttempts.forEach((a) => {
      const r = (a.assessment_result || a.result || "").toUpperCase();
      const s = (a.attempt_status || "").toLowerCase();
      const isRunning =
        s === "running" ||
        s === "attempting" ||
        r === "IN PROGRESS" ||
        r === "IN_PROGRESS";
      if (isRunning) return;

      const isPass =
        a.passed === true ||
        r === "PASS" ||
        r === "PASSED" ||
        (typeof a.score === "number" && a.score >= 60 && !r.includes("FAIL"));

      if (isPass) {
        total_successful++;
      } else {
        total_failed++;
      }
    });

    const recent_attempts = [...userAttempts]
      .sort(
        (a, b) =>
          new Date(b.started_at || b.timestamp || 0).getTime() -
          new Date(a.started_at || a.timestamp || 0).getTime(),
      )
      .slice(0, 6);

    return {
      labels,
      modules_data,
      total_attempts: userAttempts.length,
      total_successful,
      total_failed,
      recent_attempts,
    };
  };

  return (
    <AppStoreContext.Provider
      value={{
        currentUser,
        users,
        attempts,
        loading,
        login,
        logout,
        switchUser,
        addUser,
        updateUser,
        deleteUser,
        deleteAttempt,
        dropAllAttempts,
        getAttemptById,
        getDashboardCounts,
        get7DaysAttemptStats,
        getUserDashboardStats,
        refreshData,
      }}
    >
      {children}
    </AppStoreContext.Provider>
  );
}

export function useAppStore() {
  const context = useContext(AppStoreContext);
  if (!context) {
    throw new Error("useAppStore must be used within an AppStoreProvider");
  }
  return context;
}
