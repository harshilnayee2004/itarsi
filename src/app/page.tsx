"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/lib/store";

export default function RootPage() {
  const router = useRouter();
  const { currentUser, loading } = useAppStore();

  useEffect(() => {
    if (loading) return;
    if (!currentUser) {
      router.replace("/login");
    } else if (currentUser.role === "admin") {
      router.replace("/admin/dashboard");
    } else {
      router.replace("/user/dashboard");
    }
  }, [currentUser, loading, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#020617] text-white">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-[#7aa48a] border-t-transparent rounded-full animate-spin" />
        <span className="text-xs text-slate-400 font-medium">
          Loading Itarsi VR...
        </span>
      </div>
    </div>
  );
}
