"use client";

import React from "react";

interface PassFailPieChartProps {
  successful: number;
  failed: number;
}

export default function PassFailPieChart({
  successful,
  failed,
}: PassFailPieChartProps) {
  const total = successful + failed;
  const passPercent = total > 0 ? Math.round((successful / total) * 100) : 0;
  const failPercent = total > 0 ? Math.round((failed / total) * 100) : 0;

  const size = 150;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const passStrokeDashoffset =
    circumference - (passPercent / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center py-3">
      <div className="relative w-36 h-36 flex items-center justify-center">
        <svg width={size} height={size} className="transform -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={total > 0 && failed > 0 ? "#f43f5e" : "#f1f5f3"}
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          {total > 0 && successful > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke="#2e7d5b"
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={passStrokeDashoffset}
              strokeLinecap="round"
              fill="transparent"
              className="transition-all duration-500 ease-out"
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-bold text-slate-900 font-mono">
            {total > 0 ? `${passPercent}%` : "0%"}
          </span>
          <span className="text-[10px] text-slate-500 uppercase tracking-wider font-mono font-medium">
            Pass Rate
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 w-full mt-4 pt-3 border-t border-[#e2ece5]">
        <div className="p-2 rounded-lg bg-[#ecfdf5] border border-[#a7f3d0] flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-[#2e7d5b]" />
            <span className="text-[#246648] font-medium">Passed</span>
          </div>
          <span className="font-mono font-bold text-slate-900">
            {successful}{" "}
            <span className="text-[10px] text-slate-500 font-normal">
              ({passPercent}%)
            </span>
          </span>
        </div>

        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-rose-500" />
            <span className="text-rose-700 font-medium">Failed</span>
          </div>
          <span className="font-mono font-bold text-slate-900">
            {failed}{" "}
            <span className="text-[10px] text-slate-500 font-normal">
              ({failPercent}%)
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
