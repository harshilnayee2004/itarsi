"use client";

import React, { useState } from "react";

interface ModuleBarChartProps {
  moduleName: string;
  totalAttempts: number;
  labels: string[];
  counts: number[];
}

export default function ModuleBarChart({
  moduleName,
  totalAttempts,
  labels,
  counts,
}: ModuleBarChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const maxVal = Math.max(...counts, 2);
  const chartHeight = 100;
  const chartWidth = 340;
  const paddingX = 20;
  const paddingBottom = 18;
  const paddingTop = 8;

  const barWidth = Math.min(
    18,
    (chartWidth - paddingX * 2) / (counts.length * 1.5),
  );
  const availableWidth = chartWidth - paddingX * 2;
  const step = availableWidth / (counts.length || 1);

  return (
    <div className="glass-card p-3.5">
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-xs font-semibold text-slate-800">{moduleName}</h4>
        <span className="text-[11px] text-slate-500 font-mono">
          Total:{" "}
          <strong className="text-[#2e7d5b] font-semibold">
            {totalAttempts}
          </strong>
        </span>
      </div>

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-24"
          preserveAspectRatio="none"
        >
          <line
            x1={paddingX}
            y1={chartHeight - paddingBottom}
            x2={chartWidth - paddingX}
            y2={chartHeight - paddingBottom}
            stroke="#e2ece5"
          />

          {counts.map((val, idx) => {
            const x = paddingX + idx * step + (step - barWidth) / 2;
            const barHeight =
              ((val || 0) / maxVal) *
              (chartHeight - paddingBottom - paddingTop);
            const y = chartHeight - paddingBottom - barHeight;

            return (
              <g
                key={idx}
                className="cursor-pointer"
                onMouseEnter={() => setHoverIndex(idx)}
                onMouseLeave={() => setHoverIndex(null)}
              >
                <rect
                  x={x}
                  y={val === 0 ? chartHeight - paddingBottom - 1 : y}
                  width={barWidth}
                  height={val === 0 ? 1 : Math.max(barHeight, 2)}
                  rx="2"
                  fill={hoverIndex === idx ? "#246648" : "#2e7d5b"}
                  className="transition-colors"
                />

                <text
                  x={x + barWidth / 2}
                  y={chartHeight - 4}
                  fill="#64748b"
                  fontSize="8"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  {labels[idx]?.split(" ")[0]}
                </text>
              </g>
            );
          })}
        </svg>

        {hoverIndex !== null && (
          <div
            className="absolute bg-white border border-[#a7f3d0] rounded shadow-md px-2 py-0.5 text-[10px] font-mono pointer-events-none transform -translate-x-1/2 -translate-y-full mb-1 z-20"
            style={{
              left: `${((paddingX + hoverIndex * step + step / 2) / chartWidth) * 100}%`,
              top: "30%",
            }}
          >
            <span className="text-slate-600">{labels[hoverIndex]}: </span>
            <span className="text-[#2e7d5b] font-bold">
              {counts[hoverIndex]}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
