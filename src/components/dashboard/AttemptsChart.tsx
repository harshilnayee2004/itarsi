"use client";

import React, { useState } from "react";

interface AttemptsChartProps {
  labels: string[];
  counts: number[];
}

export default function AttemptsChart({ labels, counts }: AttemptsChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!labels || labels.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-slate-400 text-xs">
        No attempt data available
      </div>
    );
  }

  const maxVal = Math.max(...counts, 4);
  const chartHeight = 200;
  const chartWidth = 580;
  const paddingX = 35;
  const paddingY = 25;

  const points = counts.map((val, idx) => {
    const x =
      paddingX + (idx / (counts.length - 1 || 1)) * (chartWidth - paddingX * 2);
    const y =
      chartHeight - paddingY - (val / maxVal) * (chartHeight - paddingY * 2);
    return { x, y, val, label: labels[idx] };
  });

  // Smooth SVG path
  let pathD = "";
  points.forEach((pt, i) => {
    if (i === 0) {
      pathD += `M ${pt.x} ${pt.y}`;
    } else {
      const prev = points[i - 1];
      const cx1 = prev.x + (pt.x - prev.x) / 2;
      const cy1 = prev.y;
      const cx2 = prev.x + (pt.x - prev.x) / 2;
      const cy2 = pt.y;
      pathD += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${pt.x} ${pt.y}`;
    }
  });

  const firstPt = points[0] || { x: 0, y: 0 };
  const lastPt = points[points.length - 1] || { x: 0, y: 0 };
  const areaD = `${pathD} L ${lastPt.x} ${chartHeight - paddingY} L ${firstPt.x} ${chartHeight - paddingY} Z`;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="w-full h-56 overflow-visible"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="attemptAreaGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2e7d5b" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#2e7d5b" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Grid lines */}
        {[0, 0.5, 1].map((pct, i) => {
          const y = chartHeight - paddingY - pct * (chartHeight - paddingY * 2);
          const val = Math.round(pct * maxVal);
          return (
            <g key={i}>
              <line
                x1={paddingX}
                y1={y}
                x2={chartWidth - paddingX}
                y2={y}
                stroke="#e2ece5"
                strokeDasharray="3 3"
              />
              <text
                x={paddingX - 8}
                y={y + 3}
                fill="#64748b"
                fontSize="9"
                fontFamily="monospace"
                textAnchor="end"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Area fill */}
        <path d={areaD} fill="url(#attemptAreaGradient)" />

        {/* Line stroke */}
        <path
          d={pathD}
          fill="none"
          stroke="#2e7d5b"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Data points */}
        {points.map((pt, idx) => (
          <g
            key={idx}
            className="cursor-pointer"
            onMouseEnter={() => setHoverIndex(idx)}
            onMouseLeave={() => setHoverIndex(null)}
          >
            <circle cx={pt.x} cy={pt.y} r="12" fill="transparent" />
            <circle
              cx={pt.x}
              cy={pt.y}
              r={hoverIndex === idx ? "5.5" : "3.5"}
              fill={hoverIndex === idx ? "#246648" : "#2e7d5b"}
              stroke="#ffffff"
              strokeWidth="2"
            />
            <text
              x={pt.x}
              y={chartHeight - 6}
              fill={hoverIndex === idx ? "#0f172a" : "#64748b"}
              fontSize="9"
              fontFamily="monospace"
              fontWeight={hoverIndex === idx ? "bold" : "normal"}
              textAnchor="middle"
            >
              {pt.label}
            </text>
          </g>
        ))}
      </svg>

      {/* Clean Tooltip */}
      {hoverIndex !== null && points[hoverIndex] && (
        <div
          className="absolute bg-white border border-[#a7f3d0] rounded-lg shadow-md px-2.5 py-1 text-[11px] font-mono pointer-events-none transform -translate-x-1/2 -translate-y-full mb-2 z-20"
          style={{
            left: `${(points[hoverIndex].x / chartWidth) * 100}%`,
            top: `${(points[hoverIndex].y / chartHeight) * 100}%`,
          }}
        >
          <span className="text-slate-600">{points[hoverIndex].label}: </span>
          <span className="text-[#2e7d5b] font-bold">
            {points[hoverIndex].val}
          </span>
        </div>
      )}
    </div>
  );
}
