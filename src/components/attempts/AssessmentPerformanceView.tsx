"use client";

import React from "react";
import { Attempt, Mistake, SPADScoresBreakdown, RearCollisionScoresBreakdown, SignalRecord, DerailmentScoresBreakdown, LCGateScoresBreakdown, ModifiedSemiAutoScoresBreakdown } from "@/types";
import {
  Check,
  X,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  Gauge,
  Activity,
  Radio,
  Award,
  Zap,
  TrendingDown,
  CheckCircle2,
} from "lucide-react";

function AttemptInProgressView({ attempt }: { attempt: Attempt }) {
  return (
    <div className="space-y-4">
      {/* Live Status Banner */}
      <div className="p-5 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex items-start gap-3.5 shadow-xs">
        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
          <Activity size={20} className="animate-pulse" />
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-bold text-amber-900">
              Simulation In Progress
            </h4>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Live Attempt
            </span>
          </div>
          <p className="text-xs text-amber-800/90 leading-relaxed">
            This attempt was started on{" "}
            <span className="font-semibold">
              {attempt.started_at
                ? new Date(attempt.started_at).toLocaleTimeString()
                : "Just now"}
            </span>
            . Real-time telemetry data, speed compliance, signal observations, and performance marks will be recorded and computed once the simulation is submitted.
          </p>
        </div>
      </div>

      {/* Overview Cards (Blank / Zero state) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-white border border-[#e2ece5] shadow-xs text-xs">
          <span className="text-slate-500 block text-[11px] font-medium">
            Assessment Score
          </span>
          <strong className="text-slate-400 font-mono text-base block mt-0.5">
            -- / 100
          </strong>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-[#e2ece5] shadow-xs text-xs">
          <span className="text-slate-500 block text-[11px] font-medium">
            Signal Log
          </span>
          <strong className="text-slate-400 font-mono text-base block mt-0.5">
            0 Recorded
          </strong>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-[#e2ece5] shadow-xs text-xs">
          <span className="text-slate-500 block text-[11px] font-medium">
            Infractions
          </span>
          <strong className="text-slate-400 font-mono text-base block mt-0.5">
            0 Detected
          </strong>
        </div>
        <div className="p-3.5 rounded-xl bg-white border border-[#e2ece5] shadow-xs text-xs">
          <span className="text-slate-500 block text-[11px] font-medium">
            Telemetry Stream
          </span>
          <strong className="text-amber-600 font-mono text-xs block mt-1">
            Waiting for data...
          </strong>
        </div>
      </div>

      {/* Empty State Table Area */}
      <div className="p-8 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50">
        <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-3 shadow-2xs">
          <Gauge size={22} className="text-slate-400" />
        </div>
        <h5 className="text-xs font-semibold text-slate-700">
          No Evaluation Data Recorded Yet
        </h5>
        <p className="text-[11px] text-slate-400 max-w-sm mx-auto mt-1">
          Speed curves, braking points, signal reactions, and score breakdown will be generated after the attempt concludes.
        </p>
      </div>
    </div>
  );
}

interface AssessmentPerformanceViewProps {
  attempt: Attempt;
}

export default function AssessmentPerformanceView({
  attempt,
}: AssessmentPerformanceViewProps) {
  const { module_id, attempt_status, assessment_result, result } = attempt;

  const statusStr = (attempt_status || "").toLowerCase();
  const resStr = (assessment_result || result || "").toUpperCase();
  const isRunning =
    statusStr === "running" ||
    statusStr === "attempting" ||
    statusStr === "in_progress" ||
    resStr === "IN PROGRESS" ||
    resStr === "IN_PROGRESS" ||
    resStr === "RUNNING" ||
    (!attempt.completed_at && !attempt.completedAt && resStr === "IN PROGRESS");

  if (isRunning) {
    return <AttemptInProgressView attempt={attempt} />;
  }

  // Render generic report for Itarsi VR modules unless legacy Firozpur scenario fields are present
  const modNameLower = (attempt.module_name || (attempt as any).moduleName || "").toLowerCase();
  const isItarsiModule =
    modNameLower.includes("interior") ||
    modNameLower.includes("exterior") ||
    modNameLower.includes("starting procedure") ||
    modNameLower.includes("node information") ||
    modNameLower.includes("machine room");

  if (isItarsiModule) {
    return <GenericReport attempt={attempt} />;
  }

  // Robustly resolve module ID (supports number, string, or module name)
  let resolvedModuleId = Number(module_id || (attempt as any).moduleId);
  if (!resolvedModuleId || isNaN(resolvedModuleId)) {
    const name = (attempt.module_name || (attempt as any).moduleName || "").toLowerCase();
    if (name.includes("spad")) resolvedModuleId = 1;
    else if (name.includes("lc") || name.includes("accident") || name.includes("gate") || name.includes("crossing")) resolvedModuleId = 2;
    else if (name.includes("rear") || name.includes("collision") || name.includes("automatic")) resolvedModuleId = 3;
    else if (name.includes("derailment") || name.includes("adjacent")) resolvedModuleId = 4;
    else if (name.includes("semi") || name.includes("wrong")) resolvedModuleId = 5;
  }

  // Render module-specific report view based on resolvedModuleId
  switch (resolvedModuleId) {
    case 1:
      return <Module1Report attempt={attempt} />;
    case 2:
      return <Module2Report attempt={attempt} />;
    case 3:
      return <Module3Report attempt={attempt} />;
    case 4:
      return <Module4Report attempt={attempt} />;
    case 5:
      return <Module5Report attempt={attempt} />;
    default:
      return <GenericReport attempt={attempt} />;
  }
}

function getAspectBadge(aspect: string) {
  const norm = (aspect || "").toLowerCase().replace(/[\s_-]+/g, "");
  if (norm.includes("green") || norm === "clear") {
    return {
      bg: "bg-emerald-100 text-emerald-800 border-emerald-300",
      dot: "bg-emerald-500",
      label: "Green (Clear)",
    };
  }
  if (norm.includes("doubleyellow")) {
    return {
      bg: "bg-amber-100 text-amber-900 border-amber-300",
      dot: "bg-amber-500",
      label: "Double Yellow",
    };
  }
  if (norm.includes("yellow") || norm.includes("caution")) {
    return {
      bg: "bg-amber-50 text-amber-800 border-amber-200",
      dot: "bg-amber-400",
      label: "Caution (Yellow)",
    };
  }
  if (norm.includes("red") || norm.includes("danger") || norm.includes("stop")) {
    return {
      bg: "bg-rose-100 text-rose-800 border-rose-300",
      dot: "bg-rose-600",
      label: "Red (Danger / Stop)",
    };
  }
  return {
    bg: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
    label: aspect || "Signal",
  };
}

// -------------------------------------------------------------------------------------------------
// MODULE 1: SPAD
// -------------------------------------------------------------------------------------------------
function Module1Report({ attempt }: { attempt: Attempt }) {
  const { score, assessment_result, result, performance, telemetry, scores_breakdown, signal_records, mistakes, summary } = attempt;
  const outcome = (summary?.result || assessment_result || result || "").toUpperCase();
  const isSpad = outcome.includes("SPAD") || performance?.twb_home_signal_stop === false;
  const isSevere = outcome.includes("SEVERE");
  const isPass = summary?.is_passed !== undefined ? summary.is_passed : (outcome === "PASS" || attempt.passed === true);

  const totalPenalties =
    mistakes?.reduce((acc, m) => {
      if (typeof m === "string") return acc + 10;
      return acc + Math.abs(m.penalty || 0);
    }, 0) || 0;

  const telem = telemetry || {};

  const primarySignalReaction = (signal_records && Array.isArray(signal_records))
    ? signal_records.find((r: any) => typeof r.reaction_time_seconds === "number" && r.reaction_time_seconds > 0)?.reaction_time_seconds
    : undefined;

  const reactionTime =
    performance?.reaction_time_seconds ??
    performance?.reaction_time_sec ??
    primarySignalReaction ??
    0;

  const records: SignalRecord[] = (signal_records && Array.isArray(signal_records) && signal_records.length > 0)
    ? signal_records
    : [];

  // 100-Point Category Scores Breakdown
  const defaultScores: SPADScoresBreakdown = {
    yellow_recognition_score: (performance?.yellow_recognition === true || (performance?.yellow_recognition as any) === "PASS" || (performance?.signal_observation as any) === "PASS") ? 15 : (isPass ? 15 : 0),
    horn_usage_score: (performance?.horn_usage === true || (performance?.horn as any) === true || (performance?.horn as any) === "PASS" || telem.horn_used === true) ? 10 : (isPass ? 10 : 0),
    reaction_time_score: reactionTime > 0 ? (reactionTime <= 12.0 ? 15 : 5) : (isPass ? 15 : 0),
    max_speed_limit_score: (performance?.speed_control === true || (performance?.speed_control as any) === "PASS") ? 10 : (isPass ? 10 : 0),
    yellow_speed_control_score: (performance?.speed_control === true || (performance?.speed_control as any) === "PASS") ? 10 : (isPass ? 10 : 0),
    braking_control_score: (performance?.braking_control === true || (performance?.braking_control as any) === "PASS") ? 15 : (isPass ? 15 : 0),
    red_signal_stop_score: (performance?.twb_home_signal_stop ?? !isSpad) ? 25 : (isPass ? 25 : 0),
  };

  const sb: SPADScoresBreakdown = scores_breakdown || defaultScores;

  const isReactionPassed = performance?.reaction_time_seconds !== undefined
    ? performance.reaction_time_seconds <= 12.0
    : (sb.reaction_time_score !== undefined
      ? sb.reaction_time_score >= 10
      : (reactionTime > 0 ? reactionTime <= 12.0 : isPass));

  const isYellowPassed = performance?.yellow_recognition !== undefined
    ? Boolean(performance.yellow_recognition)
    : (sb.yellow_recognition_score !== undefined
      ? sb.yellow_recognition_score >= 10
      : Boolean((performance?.yellow_recognition as any) === "PASS" || (performance?.signal_observation as any) === "PASS" || isPass));

  const isHornPassed = performance?.horn_usage !== undefined
    ? Boolean(performance.horn_usage)
    : (sb.horn_usage_score !== undefined
      ? sb.horn_usage_score >= 8
      : Boolean((performance?.horn as any) === true || (performance?.horn as any) === "PASS" || telem.horn_used === true || isPass));

  const isSpeedPassed = performance?.speed_control !== undefined
    ? Boolean(performance.speed_control)
    : (sb.max_speed_limit_score !== undefined
      ? sb.max_speed_limit_score >= 8
      : Boolean((performance?.speed_control as any) === "PASS" || ((telem.max_speed_kph ?? 0) <= (telem.speed_limit_kph ?? 75.0))));

  const isYellowSpeedPassed = sb.yellow_speed_control_score !== undefined
    ? sb.yellow_speed_control_score >= 8
    : isSpeedPassed;

  const isBrakingPassed = performance?.braking_control !== undefined
    ? Boolean(performance.braking_control)
    : (sb.braking_control_score !== undefined
      ? sb.braking_control_score >= 10
      : Boolean((performance?.braking_control as any) === "PASS" || ((telem.harsh_braking_events ?? 0) === 0)));

  const isRedSignalPassed = performance?.twb_home_signal_stop !== undefined
    ? Boolean(performance.twb_home_signal_stop)
    : (sb.red_signal_stop_score !== undefined
      ? sb.red_signal_stop_score >= 20
      : Boolean(!isSpad && (performance?.twb_home_signal_stop !== false)));

  const scoreCategories = [
    {
      name: "Yellow Signal Recognition",
      score: sb.yellow_recognition_score ?? (isYellowPassed ? 15 : 0),
      max: 15,
      description: "Yellow caution aspect acknowledged on approach (15 pts)",
    },
    {
      name: "Horn Blow in Whistle Zone",
      score: sb.horn_usage_score ?? (isHornPassed ? 10 : 0),
      max: 10,
      description: "Sounded whistle in prescribed W/L approach zone (10 pts)",
    },
    {
      name: "Driver Reaction Time (<= 12.0s)",
      score: sb.reaction_time_score ?? (isReactionPassed ? 15 : 5),
      max: 15,
      description: `${reactionTime > 0 ? `${reactionTime.toFixed(2)}s recorded` : "Reaction time monitored"} (Benchmark <= 12.0s, 15 pts)`,
    },
    {
      name: "Speed Limit Compliance (<= 75 KPH)",
      score: sb.max_speed_limit_score ?? (isSpeedPassed ? 10 : 0),
      max: 10,
      description: `Max: ${(telem.max_speed_kph ?? 0).toFixed(1)} km/h • Limit: ${telem.speed_limit_kph ?? 75.0} km/h (10 pts)`,
    },
    {
      name: "Speed Reduction after Yellow (<= 30 KPH)",
      score: sb.yellow_speed_control_score ?? (isYellowSpeedPassed ? 10 : 0),
      max: 10,
      description: "Controlled deceleration following caution aspect (10 pts)",
    },
    {
      name: "Smooth Braking Control",
      score: sb.braking_control_score ?? (isBrakingPassed ? 15 : 5),
      max: 15,
      description: `${telem.harsh_braking_events ?? 0} harsh braking violation(s) (15 pts)`,
    },
    {
      name: "Safe Stop before RED Signal / No SPAD",
      score: sb.red_signal_stop_score ?? (isRedSignalPassed ? 25 : 0),
      max: 25,
      description: isSpad ? "Signal Passed at Danger violation" : "Safe stop before TWB Home Red Signal (25 pts)",
    },
  ];

  const parameters = [
    {
      name: "Driver Reaction Time",
      passed: isReactionPassed,
      detail: `${reactionTime > 0 ? `${reactionTime.toFixed(2)}s` : "-"} (Benchmark <= 12.0s)`,
    },
    {
      name: "Yellow Signal Recognition",
      passed: isYellowPassed,
      detail: isYellowPassed
        ? "Acknowledged on time"
        : "Signal missed or delayed",
    },
    {
      name: "Speed Limit Compliance (<= 75 KPH)",
      passed: isSpeedPassed,
      detail: isSpeedPassed
        ? "Maintained within 75 KPH limit"
        : "Speed limit exceeded",
    },
    {
      name: "Smooth Braking Control",
      passed: isBrakingPassed,
      detail: isBrakingPassed
        ? "Smooth braking curve"
        : "Harsh braking applied",
    },
    {
      name: "Warning Horn Usage in Whistle Zone",
      passed: isHornPassed,
      detail: isHornPassed
        ? "Sounded correctly in whistle zone"
        : "Horn omitted in whistle zone",
    },
    {
      name: "TWB Home Signal Stop (No SPAD)",
      passed: isRedSignalPassed,
      detail: isRedSignalPassed
        ? "Safe complete stop before Home Red Signal"
        : "Signal Passed at Danger (SPAD)",
    },
  ];

  const displayScore = summary?.score ?? score ?? 0;

  return (
    <div className="space-y-5">
      {/* SPAD Critical Alert Banner if SPAD occurred */}
      {isSpad && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-900 shadow-xs">
          <ShieldAlert className="text-rose-600 shrink-0 mt-0.5" size={20} />
          <div>
            <div className="font-bold text-sm text-rose-800 flex items-center gap-2">
              <span>CRITICAL SAFETY VIOLATION: SIGNAL PASSED AT DANGER (SPAD)</span>
            </div>
            <p className="text-xs text-rose-700 mt-1">
              Train failed to stop before the designated TWB Home Signal. Emergency automatic penalty triggered.
            </p>
          </div>
        </div>
      )}

      {/* Severe Failure Banner if severe failure */}
      {isSevere && !isSpad && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-amber-900 shadow-xs">
          <AlertTriangle className="text-amber-600 shrink-0 mt-0.5" size={20} />
          <div>
            <div className="font-bold text-sm text-amber-800 flex items-center gap-2">
              <span>SEVERE OPERATIONAL VIOLATION</span>
            </div>
            <p className="text-xs text-amber-700 mt-1">
              Major procedure infractions detected during Module 1 evaluation.
            </p>
          </div>
        </div>
      )}

      {/* KPI Overview Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Score Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Assessment Score
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-3xl font-bold tracking-tight text-slate-900 font-mono">
              {displayScore}
            </span>
            <span className="text-xs text-slate-400 font-mono">/ 100</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full ${isPass ? "bg-[#2e7d5b]" : "bg-rose-500"}`}
              style={{ width: `${Math.min(displayScore, 100)}%` }}
            />
          </div>
        </div>

        {/* Result Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Result Status
          </span>
          <div className="mt-1">
            <span
              className={`inline-block px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase tracking-wider border ${
                isPass
                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                  : isSpad
                    ? "bg-rose-100 text-rose-800 border-rose-300 font-extrabold"
                    : isSevere
                      ? "bg-amber-100 text-amber-800 border-amber-300 font-extrabold"
                      : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
            >
              {outcome || (isPass ? "PASS" : "FAIL")}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {isPass ? "Module 1 standards met" : isSpad ? "SPAD critical violation" : "Evaluation requirements missed"}
          </span>
        </div>

        {/* Reaction Time */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Reaction Time
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {reactionTime > 0 ? reactionTime.toFixed(2) : "-"}
            </span>
            <span className="text-xs text-slate-400 font-mono">sec</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {reactionTime > 0
              ? (reactionTime <= 12.0 ? "Benchmark <= 12.0s achieved" : "Reaction delayed (> 12.0s)")
              : "Reaction time tracked"}
          </span>
        </div>

        {/* Penalties */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Penalties
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span
              className={`text-2xl font-bold font-mono ${totalPenalties > 0 ? "text-rose-600" : "text-slate-700"}`}
            >
              {totalPenalties > 0 ? `-${totalPenalties}` : "0"}
            </span>
            <span className="text-xs text-slate-400 font-mono">pts</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {mistakes?.length || 0} infraction(s)
          </span>
        </div>
      </div>

      {/* 100-Point Scores Breakdown Grid */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3 text-slate-700">
          <div className="flex items-center gap-2">
            <Award size={16} className="text-[#2e7d5b]" />
            <h4 className="text-xs font-bold uppercase tracking-wider">
              100-Point Category Scores Breakdown
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-500 font-medium">
            Total: {displayScore} / 100 pts
          </span>
        </div>

        <div className="space-y-2.5">
          {scoreCategories.map((cat, idx) => {
            const pct = Math.round((cat.score / cat.max) * 100);
            return (
              <div key={idx} className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb]">
                <div className="flex justify-between items-center text-xs mb-1.5">
                  <div>
                    <span className="font-semibold text-slate-800">{cat.name}</span>
                    <span className="text-slate-400 ml-2 hidden sm:inline text-[11px]">
                      {cat.description}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 shrink-0 ml-2">
                    {cat.score} <span className="text-slate-400 font-normal">/ {cat.max} pts ({pct}%)</span>
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      pct >= 80 ? "bg-[#2e7d5b]" : pct >= 50 ? "bg-amber-500" : "bg-rose-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Telemetry Dashboard */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2 mb-3 text-slate-700">
          <Gauge size={16} className="text-[#2e7d5b]" />
          <h4 className="text-xs font-bold uppercase tracking-wider">
            Standardized Train Telemetry
          </h4>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {/* Max Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Max Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.max_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              Limit: {telem.speed_limit_kph?.toFixed(1) ?? "75.0"}
            </span>
          </div>

          {/* Avg Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Avg Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.avg_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
          </div>

          {/* Brake Apps */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Brake Apps</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.brake_applications_count ?? 0}
            </strong>
          </div>

          {/* Harsh Braking */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Harsh Braking</span>
            <strong className={`text-base font-mono ${(telem.harsh_braking_events ?? 0) > 0 ? "text-amber-600 font-bold" : "text-slate-800"}`}>
              {telem.harsh_braking_events ?? 0}
            </strong>
          </div>

          {/* Service Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Service Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.service_brake_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-slate-100 text-slate-600"
            }`}>
              {telem.service_brake_used ? "Applied" : "Not Used"}
            </span>
          </div>

          {/* Emergency Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Emergency Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              (telem.emergency_brake_used || (telem.emergency_brake_count ?? 0) > 0)
                ? "bg-rose-100 text-rose-700 font-bold"
                : "bg-[#ecfdf5] text-[#2e7d5b]"
            }`}>
              {(telem.emergency_brake_used || (telem.emergency_brake_count ?? 0) > 0) ? "Triggered" : "None"}
            </span>
          </div>

          {/* Horn Used */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Horn Blow</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              (telem.horn_used ?? (performance?.horn_usage ?? performance?.horn))
                ? "bg-[#ecfdf5] text-[#2e7d5b]"
                : "bg-rose-50 text-rose-600"
            }`}>
              {(telem.horn_used ?? (performance?.horn_usage ?? performance?.horn)) ? "Active" : "Missed"}
            </span>
          </div>
        </div>
      </div>

      {/* Signal Observation & Action Log - if signals are present */}
      {records.length > 0 && (
        <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
          <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
              <Radio size={14} className="text-[#2e7d5b]" />
              Signal Observation & Action Log
            </h4>
            <span className="text-xs text-slate-500 font-mono">
              {records.length} Signal(s) Logged
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#f8faf9] text-slate-500 border-b border-[#e2ece5]">
                <tr>
                  <th className="px-4 py-2 font-medium">Signal ID</th>
                  <th className="px-4 py-2 font-medium">Aspect</th>
                  <th className="px-4 py-2 font-medium">Entry Speed</th>
                  <th className="px-4 py-2 font-medium">Exit Speed</th>
                  <th className="px-4 py-2 font-medium">Speed Reduction</th>
                  <th className="px-4 py-2 font-medium">Reaction Time</th>
                  <th className="px-4 py-2 font-medium">Braking Action</th>
                  <th className="px-4 py-2 font-medium text-right">Compliance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f5f3]">
                {records.map((rec, i) => {
                  const aspectBadge = getAspectBadge(rec.aspect);
                  return (
                    <tr key={i} className="hover:bg-[#fcfdfd]">
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-800">
                        {rec.signal_name}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border ${aspectBadge.bg}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${aspectBadge.dot}`} />
                          {aspectBadge.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {rec.entry_speed_kph?.toFixed(1)} km/h
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {rec.exit_speed_kph?.toFixed(1)} km/h
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#2e7d5b]">
                        -{rec.speed_reduction_kph?.toFixed(1)} km/h
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700 font-semibold">
                        {rec.reaction_time_seconds ? `${rec.reaction_time_seconds.toFixed(2)}s` : "-"}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex gap-1">
                          {rec.brake_used && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 text-[10px] font-mono border border-amber-200">
                              Pneumatic
                            </span>
                          )}
                          {rec.regen_used && (
                            <span className="px-1.5 py-0.5 rounded bg-[#ecfdf5] text-[#2e7d5b] text-[10px] font-mono border border-[#a7f3d0]">
                              Dynamic
                            </span>
                          )}
                          {!rec.brake_used && !rec.regen_used && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-mono">
                              None
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${
                            rec.speed_compliant
                              ? "bg-[#ecfdf5] text-[#2e7d5b] border border-[#a7f3d0]"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {rec.speed_compliant ? "Compliant" : "Violation"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Performance Parameters Checklist */}
      <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
            <Activity size={14} className="text-[#2e7d5b]" />
            SPAD Performance Audit
          </h4>
          <span className="text-xs text-[#2e7d5b] font-mono font-medium">
            {parameters.filter((p) => p.passed).length} / {parameters.length} Pass
          </span>
        </div>

        <div className="divide-y divide-[#f1f5f3]">
          {parameters.map((param, i) => (
            <div
              key={i}
              className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-[#fcfdfd]"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                    param.passed
                      ? "bg-[#ecfdf5] text-[#2e7d5b]"
                      : "bg-rose-50 text-rose-600"
                  }`}
                >
                  {param.passed ? <Check size={13} strokeWidth={2.5} /> : <X size={13} strokeWidth={2.5} />}
                </div>
                <div>
                  <span className="font-medium text-slate-800">{param.name}</span>
                  <span className="text-slate-400 ml-2 hidden sm:inline">{param.detail}</span>
                </div>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold uppercase ${
                  param.passed ? "text-[#2e7d5b]" : "text-rose-600"
                }`}
              >
                {param.passed ? "Pass" : "Fail"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Mistakes Table */}
      <MistakesList mistakes={mistakes} />
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// MODULE 2: Accident at LC Gate
// -------------------------------------------------------------------------------------------------
// -------------------------------------------------------------------------------------------------
// MODULE 2: Accident at LC Gate
// -------------------------------------------------------------------------------------------------
function Module2Report({ attempt }: { attempt: Attempt }) {
  const { score, totalMarks, maxMarks, percentage, assessment_result, result, summary, scores_breakdown, marksBreakdown, performance, telemetry, signal_records, mistakes } = attempt;
  const outcome = (summary?.result || assessment_result || result || "PASS").toUpperCase();
  const isPass = summary?.is_passed !== undefined ? summary.is_passed : (outcome === "PASS" || attempt.passed === true);
  const finalScore = summary?.score ?? score ?? totalMarks ?? (isPass ? 100 : 0);
  const isCritical = summary?.critical_failure || (!isPass && (summary?.critical_failure_reason || "").length > 0);
  const criticalReason = summary?.critical_failure_reason || "Critical collision event: Train collided with road vehicle at LC gate.";

  const totalPenalties =
    mistakes?.reduce((acc, m) => {
      if (typeof m === "string") return acc + 10;
      return acc + Math.abs(m.penalty || 0);
    }, 0) || 0;

  const primarySignalReaction = (signal_records && Array.isArray(signal_records))
    ? signal_records.find((r: any) => typeof r.reaction_time_seconds === "number" && r.reaction_time_seconds > 0)?.reaction_time_seconds
    : undefined;

  const reactionTime =
    performance?.reaction_time_seconds ??
    performance?.reaction_time_sec ??
    primarySignalReaction ??
    0;

  const telem = telemetry || {};
  const effectiveSpeedLimit =
    telem.speed_limit_kph && telem.speed_limit_kph !== 40.0 && telem.speed_limit_kph !== 40
      ? telem.speed_limit_kph
      : 75.0;

  const defaultScores: LCGateScoresBreakdown = {
    horn_score: (performance?.horn_usage === "PASS" || performance?.horn_usage === true || performance?.horn === "PASS" || performance?.horn === true || telem.horn_used === true) ? 15 : (isPass ? 15 : 0),
    signal_observation_score: (performance?.signal_observation === "PASS" || performance?.signal_observation === true) ? 15 : (isPass ? 15 : 0),
    driver_reaction_score: (performance?.driver_reaction === "PASS" || performance?.driver_reaction === true) ? 25 : (isPass ? 25 : 0),
    brake_application_score: (performance?.brake_application === "PASS" || performance?.brake_application === true || performance?.braking_control === "PASS" || performance?.braking_control === true) ? 20 : (isPass ? 20 : 0),
    speed_control_score: (performance?.speed_control === "PASS" || performance?.speed_control === true) ? 25 : (isPass ? 25 : 0),
  };

  const sb: LCGateScoresBreakdown = scores_breakdown || defaultScores;

  const isHornPassed = performance?.horn_usage !== undefined
    ? (performance.horn_usage === "PASS" || performance.horn_usage === true)
    : (sb.horn_score !== undefined
      ? sb.horn_score >= 10
      : (sb.max_speed_limit_score !== undefined
        ? sb.max_speed_limit_score >= 10
        : Boolean(telem.horn_used === true || marksBreakdown?.hornMarks || isPass)));

  const isSignalPassed = performance?.signal_observation !== undefined
    ? (performance.signal_observation === "PASS" || performance.signal_observation === true)
    : (sb.signal_observation_score !== undefined
      ? sb.signal_observation_score >= 10
      : isPass);

  const isReactionPassed = performance?.driver_reaction !== undefined
    ? (performance.driver_reaction === "PASS" || performance.driver_reaction === true)
    : (sb.driver_reaction_score !== undefined
      ? sb.driver_reaction_score >= 15
      : (sb.red_signal_score !== undefined
        ? sb.red_signal_score >= 15
        : (!isCritical && isPass)));

  const isBrakePassed = performance?.brake_application !== undefined
    ? (performance.brake_application === "PASS" || performance.brake_application === true)
    : (sb.brake_application_score !== undefined
      ? sb.brake_application_score >= 15
      : (sb.brake_regen_score !== undefined
        ? sb.brake_regen_score >= 15
        : Boolean((performance?.braking_control === "PASS" || (performance?.braking_control as any) === true) || isPass)));

  const isSpeedPassed = performance?.speed_control !== undefined
    ? (performance.speed_control === "PASS" || performance.speed_control === true)
    : (sb.speed_control_score !== undefined
      ? sb.speed_control_score >= 15
      : (sb.signal_speed_control_score !== undefined
        ? sb.signal_speed_control_score >= 15
        : Boolean((telem.max_speed_kph ?? 0) <= effectiveSpeedLimit)));

  const isTrainControlPassed = performance?.train_control !== undefined
    ? (performance.train_control === "PASS" || performance.train_control === true)
    : (!isCritical && isPass);

  const scoreCategories = [
    {
      name: "Warning Horn Sounding (W/L Rules Compliance)",
      score: sb.horn_score ?? sb.max_speed_limit_score ?? (isHornPassed ? 15 : 0),
      max: 15,
      description: "Continuous/intermittent whistle sounded passing W/L board (15 pts)",
    },
    {
      name: "LC Gate Signal Observation & Acknowledgment",
      score: sb.signal_observation_score ?? (isSignalPassed ? 15 : 0),
      max: 15,
      description: "Observed & acknowledged caution signal on approach (15 pts)",
    },
    {
      name: "Driver Hazard Reaction & Safe Distance",
      score: sb.driver_reaction_score ?? sb.red_signal_score ?? (isReactionPassed ? 25 : 0),
      max: 25,
      description: isCritical ? "Collision with road vehicle at LC gate" : "Prompt hazard detection and emergency stopping response (25 pts)",
    },
    {
      name: "Braking Response & Smooth Control",
      score: sb.brake_application_score ?? sb.brake_regen_score ?? (isBrakePassed ? 20 : 0),
      max: 20,
      description: "Timely and effective brake application before gate zone (20 pts)",
    },
    {
      name: "Speed Control Approaching LC Gate",
      score: sb.speed_control_score ?? sb.signal_speed_control_score ?? (isSpeedPassed ? 25 : 0),
      max: 25,
      description: `Max: ${(telem.max_speed_kph ?? 0).toFixed(1)} km/h • Limit: ${effectiveSpeedLimit.toFixed(1)} km/h (25 pts)`,
    },
  ];

  const parameters = [
    {
      name: "Warning Horn Usage (W/L Rules)",
      passed: isHornPassed,
      detail: isHornPassed
        ? "Sounded correctly in required whistle approach zone"
        : "Horn omitted passing W/L board",
    },
    {
      name: "LC Gate Signal Observation & Verification",
      passed: isSignalPassed,
      detail: isSignalPassed
        ? "Signal aspect observed and acknowledged correctly on approach"
        : "Signal observation missed or delayed",
    },
    {
      name: "Driver Hazard Reaction & Safe Margin",
      passed: isReactionPassed,
      detail: isReactionPassed
        ? "Prompt hazard detection and emergency stopping response initiated"
        : "Delayed hazard reaction / collision event",
    },
    {
      name: "Braking Application Before Gate",
      passed: isBrakePassed,
      detail: isBrakePassed
        ? "Smooth and effective brake application executed before crossing"
        : "Harsh or late braking application",
    },
    {
      name: "Approach Speed Control (<= 75 KPH)",
      passed: isSpeedPassed,
      detail: isSpeedPassed
        ? `Max speed ${(telem.max_speed_kph ?? 0).toFixed(1)} km/h within ${effectiveSpeedLimit.toFixed(1)} km/h threshold`
        : `Speed limit exceeded (${(telem.max_speed_kph ?? 0).toFixed(1)} km/h > ${effectiveSpeedLimit.toFixed(1)} km/h)`,
    },
    {
      name: "Overall Train Control & Accident Prevention",
      passed: isTrainControlPassed,
      detail: isTrainControlPassed
        ? "Accident prevention and overall train management achieved"
        : (isCritical ? criticalReason : "Train control procedure infraction detected"),
    },
  ];

  const records: SignalRecord[] =
    signal_records &&
    Array.isArray(signal_records) &&
    signal_records.length > 0
      ? signal_records
      : [];

  return (
    <div className="space-y-5">
      {/* Critical Failure Banner if triggered */}
      {isCritical && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-3 text-rose-900 shadow-xs">
          <ShieldAlert className="text-rose-600 shrink-0 mt-0.5" size={22} />
          <div>
            <div className="font-bold text-sm text-rose-800 flex items-center gap-2">
              <span>CRITICAL LC GATE INCIDENT: COLLISION AT CROSSING</span>
            </div>
            <p className="text-xs text-rose-700 mt-1">
              {criticalReason}
            </p>
          </div>
        </div>
      )}

      {/* KPI Overview Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Score Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Assessment Score
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-3xl font-bold tracking-tight text-slate-900 font-mono">
              {finalScore}
            </span>
            <span className="text-xs text-slate-400 font-mono">/ 100</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full ${isPass ? "bg-[#2e7d5b]" : "bg-rose-500"}`}
              style={{ width: `${Math.min(finalScore, 100)}%` }}
            />
          </div>
        </div>

        {/* Result Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Evaluation Result
          </span>
          <div className="mt-1">
            <span
              className={`inline-block px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase tracking-wider border ${
                isPass
                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                  : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
            >
              {outcome}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {isPass ? "LC Gate safety standards met" : isCritical ? "Collision critical failure" : "Evaluation requirements missed"}
          </span>
        </div>

        {/* Max Speed Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Max Approach Speed
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {(telem.max_speed_kph ?? 0).toFixed(1)}
            </span>
            <span className="text-xs text-slate-400 font-mono">km/h</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            Authorized limit: {effectiveSpeedLimit.toFixed(1)} km/h
          </span>
        </div>

        {/* Penalties */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Penalties
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span
              className={`text-2xl font-bold font-mono ${totalPenalties > 0 ? "text-rose-600" : "text-slate-700"}`}
            >
              {totalPenalties > 0 ? `-${totalPenalties}` : "0"}
            </span>
            <span className="text-xs text-slate-400 font-mono">pts</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {mistakes?.length || 0} infraction(s)
          </span>
        </div>
      </div>

      {/* 100-Point Category Scores Breakdown */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3 text-slate-700">
          <div className="flex items-center gap-2">
            <Award size={16} className="text-[#2e7d5b]" />
            <h4 className="text-xs font-bold uppercase tracking-wider">
              100-Point Category Scores Breakdown
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-500 font-medium">
            Total: {finalScore} / 100 pts
          </span>
        </div>

        <div className="space-y-2.5">
          {scoreCategories.map((cat, idx) => {
            const pct = Math.round((cat.score / cat.max) * 100);
            return (
              <div key={idx} className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb]">
                <div className="flex justify-between items-center text-xs mb-1.5">
                  <div>
                    <span className="font-semibold text-slate-800">{cat.name}</span>
                    <span className="text-slate-400 ml-2 hidden sm:inline text-[11px]">
                      {cat.description}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 shrink-0 ml-2">
                    {cat.score} <span className="text-slate-400 font-normal">/ {cat.max} pts ({pct}%)</span>
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      pct >= 80 ? "bg-[#2e7d5b]" : pct >= 50 ? "bg-amber-500" : "bg-rose-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Telemetry Dashboard */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2 mb-3 text-slate-700">
          <Gauge size={16} className="text-[#2e7d5b]" />
          <h4 className="text-xs font-bold uppercase tracking-wider">
            Standardized Train Telemetry
          </h4>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {/* Max Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Max Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.max_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              Limit: {effectiveSpeedLimit.toFixed(1)}
            </span>
          </div>

          {/* Avg Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Avg Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.avg_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
          </div>

          {/* Brake Apps */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Brake Apps</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.brake_applications_count ?? 0}
            </strong>
          </div>

          {/* Harsh Deceleration */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Harsh Spikes</span>
            <strong className={`text-base font-mono ${(telem.harsh_braking_events ?? 0) > 0 ? "text-amber-600 font-bold" : "text-slate-800"}`}>
              {telem.harsh_braking_events ?? 0}
            </strong>
          </div>

          {/* Service Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Service Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.service_brake_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-slate-100 text-slate-600"
            }`}>
              {telem.service_brake_used ? "Applied" : "Not Used"}
            </span>
          </div>

          {/* Emergency Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Emergency Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.emergency_brake_used
                ? "bg-rose-100 text-rose-700 font-bold"
                : "bg-[#ecfdf5] text-[#2e7d5b]"
            }`}>
              {telem.emergency_brake_used ? "Triggered" : "None"}
            </span>
          </div>

          {/* Horn Used */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Warning Horn</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.horn_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-rose-50 text-rose-600"
            }`}>
              {telem.horn_used ? "Sounded" : "Omitted"}
            </span>
          </div>
        </div>
      </div>

      {/* Signal Observation & Action Log - only show if records present */}
      {records.length > 0 && (
        <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
          <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
              <Radio size={14} className="text-[#2e7d5b]" />
              Signal Observation & Action Log
            </h4>
            <span className="text-xs text-slate-500 font-mono">
              {records.length} Signal(s) Logged
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#f8faf9] text-slate-500 border-b border-[#e2ece5]">
                <tr>
                  <th className="px-4 py-2 font-medium">Signal ID</th>
                  <th className="px-4 py-2 font-medium">Aspect</th>
                  <th className="px-4 py-2 font-medium">Entry Speed</th>
                  <th className="px-4 py-2 font-medium">Exit Speed</th>
                  <th className="px-4 py-2 font-medium">Speed Reduction</th>
                  <th className="px-4 py-2 font-medium">Reaction Time</th>
                  <th className="px-4 py-2 font-medium">Braking Action</th>
                  <th className="px-4 py-2 font-medium text-right">Compliance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f5f3]">
                {records.map((rec, i) => {
                  const aspectBadge = getAspectBadge(rec.aspect);
                  return (
                    <tr key={i} className="hover:bg-[#fcfdfd]">
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-800">
                        {rec.signal_name}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border ${aspectBadge.bg}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${aspectBadge.dot}`} />
                          {aspectBadge.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {rec.entry_speed_kph?.toFixed(1)} km/h
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {rec.exit_speed_kph?.toFixed(1)} km/h
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#2e7d5b]">
                        -{rec.speed_reduction_kph?.toFixed(1)} km/h
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {rec.reaction_time_seconds ? `${rec.reaction_time_seconds.toFixed(2)}s` : "-"}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1">
                          {rec.brake_used && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-mono">
                              Service
                            </span>
                          )}
                          {rec.regen_used && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono">
                              Regen
                            </span>
                          )}
                          {!rec.brake_used && !rec.regen_used && (
                            <span className="text-slate-400 text-[11px]">Coast</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={`font-mono text-[11px] font-bold uppercase inline-block px-2 py-0.5 rounded border ${
                            rec.speed_compliant
                              ? "bg-[#ecfdf5] text-[#2e7d5b] border-[#a7f3d0]"
                              : "bg-rose-50 text-rose-600 border-rose-200"
                          }`}
                        >
                          {rec.speed_compliant ? "PASS" : "FAIL"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Safety & Competency Audit Matrix */}
      <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
            <Activity size={14} className="text-[#2e7d5b]" />
            LC Gate Safety & Competency Audit Matrix
          </h4>
          <span className="text-xs text-[#2e7d5b] font-mono font-medium">
            {parameters.filter((p) => p.passed).length} / {parameters.length} Pass
          </span>
        </div>

        <div className="divide-y divide-[#f1f5f3]">
          {parameters.map((param, i) => (
            <div
              key={i}
              className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-[#fcfdfd]"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                    param.passed
                      ? "bg-[#ecfdf5] text-[#2e7d5b]"
                      : "bg-rose-50 text-rose-600"
                  }`}
                >
                  {param.passed ? <Check size={13} strokeWidth={2.5} /> : <X size={13} strokeWidth={2.5} />}
                </div>
                <div>
                  <span className="font-medium text-slate-800">{param.name}</span>
                  <span className="text-slate-400 ml-2 hidden sm:inline">{param.detail}</span>
                </div>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold uppercase ${
                  param.passed ? "text-[#2e7d5b]" : "text-rose-600"
                }`}
              >
                {param.passed ? "Pass" : "Fail"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Mistakes Table */}
      <MistakesList mistakes={mistakes} />
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// MODULE 3: Rear Collision in Automatic Section
// -------------------------------------------------------------------------------------------------
function Module3Report({ attempt }: { attempt: Attempt }) {
  const { score, assessment_result, result, summary, scores_breakdown, performance, telemetry, signal_records, mistakes } = attempt;
  const outcome = (summary?.result || assessment_result || result || "PASS").toUpperCase();
  const isPass = summary?.is_passed !== undefined ? summary.is_passed : (outcome === "PASS" || attempt.passed === true);
  const isCritical = summary?.critical_failure ?? (!isPass && Boolean(summary?.critical_failure_reason));
  const criticalReason = summary?.critical_failure_reason || "Critical safety violation (SPAD / Collision) triggered in Automatic Block Section.";
  const displayScore = summary?.score ?? score ?? 0;

  const totalPenalties =
    mistakes?.reduce((acc, m) => {
      if (typeof m === "string") return acc + 10;
      return acc + Math.abs(m.penalty || 0);
    }, 0) || 0;

  const telem = telemetry || {};

  const primarySignalReaction = (signal_records && Array.isArray(signal_records))
    ? signal_records.find((r: any) => typeof r.reaction_time_seconds === "number" && r.reaction_time_seconds > 0)?.reaction_time_seconds
    : undefined;

  const reactionTime =
    performance?.reaction_time_seconds ??
    performance?.reaction_time_sec ??
    primarySignalReaction ??
    0;

  // 100-Point Category Scores Breakdown
  const defaultScores: RearCollisionScoresBreakdown = {
    signal_observation_score: (performance?.signal_observation === "PASS" || (performance?.signal_observation as any) === true) ? 25 : (isPass ? 25 : 0),
    max_speed_limit_score: (performance?.speed_control === "PASS" || (performance?.speed_control as any) === true) ? 10 : (isPass ? 10 : 0),
    signal_speed_control_score: (performance?.speed_control === "PASS" || (performance?.speed_control as any) === true) ? 15 : (isPass ? 15 : 0),
    brake_regen_score: (performance?.brake_regen_response === "PASS" || (performance?.brake_regen_response as any) === true) ? 15 : (isPass ? 15 : 0),
    red_signal_score: (performance?.red_signal_response === "PASS" || (performance?.red_signal_response as any) === true) ? 25 : (isPass ? 25 : 0),
    restricted_speed_score: (performance?.restricted_speed_control === "PASS" || (performance?.restricted_speed_control as any) === true) ? 10 : (isPass ? 10 : 0),
  };

  const sb: RearCollisionScoresBreakdown = scores_breakdown || defaultScores;

  const isSignalPassed = sb.signal_observation_score !== undefined
    ? sb.signal_observation_score >= 15
    : Boolean(performance?.signal_observation === "PASS" || (performance?.signal_observation as any) === true || isPass);

  const isSpeedLimitPassed = sb.max_speed_limit_score !== undefined
    ? sb.max_speed_limit_score >= 8
    : Boolean(performance?.speed_control === "PASS" || (performance?.speed_control as any) === true || isPass);

  const isSignalSpeedPassed = sb.signal_speed_control_score !== undefined
    ? sb.signal_speed_control_score >= 10
    : Boolean(performance?.speed_control === "PASS" || (performance?.speed_control as any) === true || isPass);

  const isBrakePassed = sb.brake_regen_score !== undefined
    ? sb.brake_regen_score >= 10
    : Boolean(performance?.brake_regen_response === "PASS" || (performance?.brake_regen_response as any) === true || isPass);

  const isRedSignalPassed = sb.red_signal_score !== undefined
    ? sb.red_signal_score >= 15
    : Boolean(performance?.red_signal_response === "PASS" || (performance?.red_signal_response as any) === true || isPass);

  const isRestrictedPassed = sb.restricted_speed_score !== undefined
    ? sb.restricted_speed_score >= 8
    : Boolean(performance?.restricted_speed_control === "PASS" || (performance?.restricted_speed_control as any) === true || isPass);

  const isTrainControlPassed = (performance?.train_control || (isPass ? "PASS" : "FAIL")) === "PASS";

  const scoreCategories = [
    {
      name: "ABS Signal Aspects Compliance",
      score: sb.signal_observation_score ?? (isSignalPassed ? 25 : 10),
      max: 25,
      description: "Observation & compliance with Automatic Block Signal aspects",
    },
    {
      name: "Speed Limit Compliance (<= 75 KPH)",
      score: sb.max_speed_limit_score ?? (isSpeedLimitPassed ? 10 : 0),
      max: 10,
      description: `Max: ${(telem.max_speed_kph ?? 0).toFixed(1)} km/h • Limit: ${telem.speed_limit_kph ?? 75.0} km/h`,
    },
    {
      name: "Signal-Specific Speed Controls",
      score: sb.signal_speed_control_score ?? (isSignalSpeedPassed ? 15 : 5),
      max: 15,
      description: "Speed reduction according to Double Yellow & Yellow signals",
    },
    {
      name: "Air Brake & Regenerative Brake Usage",
      score: sb.brake_regen_score ?? (isBrakePassed ? 15 : 5),
      max: 15,
      description: "Coordinated application of air brakes and regenerative braking",
    },
    {
      name: "Stopping before RED Signal / No SPAD",
      score: sb.red_signal_score ?? (isRedSignalPassed ? 25 : 0),
      max: 25,
      description: "Mandatory stop before Danger Aspect / Accident prevention",
    },
    {
      name: "Restricted Speed Running (<= 15 KPH)",
      score: sb.restricted_speed_score ?? (isRestrictedPassed ? 10 : 0),
      max: 10,
      description: "Cautious speed control following caution/danger signals",
    },
  ];

  const parameters = [
    {
      name: "ABS Signal Aspects Compliance",
      passed: isSignalPassed,
      detail: "Signal aspect sequence correctly observed and complied with",
    },
    {
      name: "Speed Limit Compliance (<= 75 KPH)",
      passed: isSpeedLimitPassed,
      detail: `Max speed ${(telem.max_speed_kph ?? 0).toFixed(1)} km/h within 75.0 km/h threshold`,
    },
    {
      name: "Brake & Regenerative Response",
      passed: isBrakePassed,
      detail: "Smooth brake application with regenerative assistance",
    },
    {
      name: "Red Signal Compliance & Complete Stop",
      passed: isRedSignalPassed,
      detail: "Train brought to safe full stop before Red Signal / No SPAD",
    },
    {
      name: "Restricted Speed Control (<= 15 KPH)",
      passed: isRestrictedPassed,
      detail: "Maintained controlled restricted speed in critical sections",
    },
    {
      name: "Automatic Section Train Control",
      passed: isTrainControlPassed,
      detail: "Rear collision avoided with train ahead in automatic block",
    },
  ];

  const records: SignalRecord[] =
    signal_records &&
    Array.isArray(signal_records) &&
    signal_records.length > 0
      ? signal_records
      : [];

  const getAspectBadge = (aspect: string) => {
    switch (aspect?.toLowerCase()) {
      case "green":
        return {
          bg: "bg-emerald-100 text-emerald-800 border-emerald-300",
          dot: "bg-emerald-500",
          label: "Green (Clear)",
        };
      case "doubleyellow":
        return {
          bg: "bg-amber-100 text-amber-900 border-amber-300",
          dot: "bg-amber-500",
          label: "Double Yellow (Attention)",
        };
      case "yellow":
        return {
          bg: "bg-amber-50 text-amber-800 border-amber-200",
          dot: "bg-amber-400",
          label: "Yellow (Caution)",
        };
      case "red":
        return {
          bg: "bg-rose-100 text-rose-800 border-rose-300",
          dot: "bg-rose-600",
          label: "Red (Danger / Stop)",
        };
      default:
        return {
          bg: "bg-slate-100 text-slate-700 border-slate-200",
          dot: "bg-slate-400",
          label: aspect,
        };
    }
  };

  return (
    <div className="space-y-5">
      {/* Critical Failure Banner if triggered */}
      {isCritical && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-3 text-rose-900 shadow-xs">
          <ShieldAlert className="text-rose-600 shrink-0 mt-0.5" size={22} />
          <div>
            <div className="font-bold text-sm text-rose-800 flex items-center gap-2">
              <span>CRITICAL SAFETY FAILURE: REAR COLLISION / SPAD VIOLATION</span>
            </div>
            <p className="text-xs text-rose-700 mt-1">
              {criticalReason}
            </p>
          </div>
        </div>
      )}

      {/* KPI Overview Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Score Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Assessment Score
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-3xl font-bold tracking-tight text-slate-900 font-mono">
              {displayScore}
            </span>
            <span className="text-xs text-slate-400 font-mono">/ 100</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full ${isPass ? "bg-[#2e7d5b]" : "bg-rose-500"}`}
              style={{ width: `${Math.min(displayScore, 100)}%` }}
            />
          </div>
        </div>

        {/* Result Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Result Status
          </span>
          <div className="mt-1">
            <span
              className={`inline-block px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase tracking-wider border ${
                isPass
                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                  : "bg-rose-50 text-rose-700 border-rose-200"
              }`}
            >
              {outcome}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {isPass ? "Rear collision standards met" : isCritical ? "Critical safety failure" : "Evaluation threshold missed"}
          </span>
        </div>

        {/* Max Speed Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Max Train Speed
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {(telem.max_speed_kph ?? 0).toFixed(1)}
            </span>
            <span className="text-xs text-slate-400 font-mono">km/h</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            Threshold: &lt;= {telem.speed_limit_kph ?? 75.0} km/h
          </span>
        </div>

        {/* Penalties */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Penalties
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span
              className={`text-2xl font-bold font-mono ${totalPenalties > 0 ? "text-rose-600" : "text-slate-700"}`}
            >
              {totalPenalties > 0 ? `-${totalPenalties}` : "0"}
            </span>
            <span className="text-xs text-slate-400 font-mono">pts</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {mistakes?.length || 0} infraction(s)
          </span>
        </div>
      </div>

      {/* 100-Point Category Scores Breakdown */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3 text-slate-700">
          <div className="flex items-center gap-2">
            <Award size={16} className="text-[#2e7d5b]" />
            <h4 className="text-xs font-bold uppercase tracking-wider">
              100-Point Category Scores Breakdown
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-500 font-medium">
            Total: {displayScore} / 100 pts
          </span>
        </div>

        <div className="space-y-2.5">
          {scoreCategories.map((cat, idx) => {
            const pct = Math.round((cat.score / cat.max) * 100);
            return (
              <div key={idx} className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb]">
                <div className="flex justify-between items-center text-xs mb-1.5">
                  <div>
                    <span className="font-semibold text-slate-800">{cat.name}</span>
                    <span className="text-slate-400 ml-2 hidden sm:inline text-[11px]">
                      {cat.description}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 shrink-0 ml-2">
                    {cat.score} <span className="text-slate-400 font-normal">/ {cat.max} pts ({pct}%)</span>
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      pct >= 80 ? "bg-[#2e7d5b]" : pct >= 50 ? "bg-amber-500" : "bg-rose-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Telemetry Dashboard */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2 mb-3 text-slate-700">
          <Gauge size={16} className="text-[#2e7d5b]" />
          <h4 className="text-xs font-bold uppercase tracking-wider">
            Standardized Train Telemetry
          </h4>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {/* Max Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Max Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.max_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              Limit: {telem.speed_limit_kph?.toFixed(1) ?? "75.0"}
            </span>
          </div>

          {/* Avg Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Avg Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.avg_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
          </div>

          {/* Brake Apps */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Brake Apps</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.brake_applications_count ?? 0}
            </strong>
          </div>

          {/* Harsh Braking */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Harsh Braking</span>
            <strong className={`text-base font-mono ${(telem.harsh_braking_events ?? 0) > 0 ? "text-amber-600 font-bold" : "text-slate-800"}`}>
              {telem.harsh_braking_events ?? 0}
            </strong>
          </div>

          {/* Service Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Service Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.service_brake_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-slate-100 text-slate-600"
            }`}>
              {telem.service_brake_used ? "Applied" : "Not Used"}
            </span>
          </div>

          {/* Emergency Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Emergency Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.emergency_brake_used
                ? "bg-rose-100 text-rose-700 font-bold"
                : "bg-[#ecfdf5] text-[#2e7d5b]"
            }`}>
              {telem.emergency_brake_used ? "Triggered" : "None"}
            </span>
          </div>

          {/* Horn Used */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Horn Blow</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.horn_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-rose-50 text-rose-600"
            }`}>
              {telem.horn_used ? "Active" : "Missed"}
            </span>
          </div>
        </div>
      </div>

      {/* ABS Signal Passage Telemetry & Sequence Log */}
      <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
            <Radio size={14} className="text-[#2e7d5b]" />
            ABS Signal Passage Telemetry & Sequence Log
          </h4>
          <span className="text-xs text-slate-500 font-mono">
            {records.length} Signal(s) Evaluated
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f8faf9] text-slate-500 border-b border-[#e2ece5]">
              <tr>
                <th className="px-4 py-2 font-medium">Signal ID</th>
                <th className="px-4 py-2 font-medium">Aspect</th>
                <th className="px-4 py-2 font-medium">Entry Speed</th>
                <th className="px-4 py-2 font-medium">Exit Speed</th>
                <th className="px-4 py-2 font-medium">Reduction</th>
                <th className="px-4 py-2 font-medium">Reaction</th>
                <th className="px-4 py-2 font-medium">Braking Action</th>
                <th className="px-4 py-2 font-medium text-right">Compliance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f3]">
              {records.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-6 text-center text-xs text-slate-400 italic"
                  >
                    No signal observation records recorded for this attempt.
                  </td>
                </tr>
              ) : (
                records.map((rec, i) => {
                  const aspectBadge = getAspectBadge(rec.aspect);
                  return (
                  <tr key={i} className="hover:bg-[#fcfdfd]">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-800">
                      {rec.signal_name}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border ${aspectBadge.bg}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${aspectBadge.dot}`} />
                        {aspectBadge.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {rec.entry_speed_kph?.toFixed(1)} km/h
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {rec.exit_speed_kph?.toFixed(1)} km/h
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#2e7d5b]">
                      -{rec.speed_reduction_kph?.toFixed(1)} km/h
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {rec.reaction_time_seconds ? `${rec.reaction_time_seconds.toFixed(2)}s` : "-"}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1">
                        {rec.brake_used && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-mono">
                            Service
                          </span>
                        )}
                        {rec.regen_used && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono">
                            Regen
                          </span>
                        )}
                        {!rec.brake_used && !rec.regen_used && (
                          <span className="text-slate-400 text-[11px]">Coast</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className={`font-mono text-[11px] font-bold uppercase inline-block px-2 py-0.5 rounded border ${
                          rec.speed_compliant
                            ? "bg-[#ecfdf5] text-[#2e7d5b] border-[#a7f3d0]"
                            : "bg-rose-50 text-rose-600 border-rose-200"
                        }`}
                      >
                        {rec.speed_compliant ? "PASS" : "FAIL"}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          </table>
        </div>
      </div>

      {/* Performance Parameters Checklist */}
      <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
            <Activity size={14} className="text-[#2e7d5b]" />
            Automatic Block Section Safety Audit
          </h4>
          <span className="text-xs text-[#2e7d5b] font-mono font-medium">
            {parameters.filter((p) => p.passed).length} / {parameters.length} Pass
          </span>
        </div>

        <div className="divide-y divide-[#f1f5f3]">
          {parameters.map((param, i) => (
            <div
              key={i}
              className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-[#fcfdfd]"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                    param.passed
                      ? "bg-[#ecfdf5] text-[#2e7d5b]"
                      : "bg-rose-50 text-rose-600"
                  }`}
                >
                  {param.passed ? <Check size={13} strokeWidth={2.5} /> : <X size={13} strokeWidth={2.5} />}
                </div>
                <div>
                  <span className="font-medium text-slate-800">{param.name}</span>
                  <span className="text-slate-400 ml-2 hidden sm:inline">{param.detail}</span>
                </div>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold uppercase ${
                  param.passed ? "text-[#2e7d5b]" : "text-rose-600"
                }`}
              >
                {param.passed ? "Pass" : "Fail"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Mistakes Table */}
      <MistakesList mistakes={mistakes} />
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// MODULE 4: Derailment on Adjacent Line
// -------------------------------------------------------------------------------------------------
// -------------------------------------------------------------------------------------------------
// MODULE 4: Derailment on Adjacent Line
// -------------------------------------------------------------------------------------------------
function Module4Report({ attempt }: { attempt: Attempt }) {
  const { score, assessment_result, result, summary, scores_breakdown, performance, telemetry, signal_records, mistakes } = attempt;
  const outcome = (assessment_result || result || "PASS").toUpperCase();
  const isPass = outcome === "PASS" || attempt.passed === true;
  const safeStop = summary?.safe_stop_detected ?? isPass;
  const collision = summary?.collision_detected ?? !isPass;

  const totalPenalties =
    mistakes?.reduce((acc, m) => {
      if (typeof m === "string") return acc + 10;
      return acc + Math.abs(m.penalty || 0);
    }, 0) || 0;

  const primarySignalReaction = (signal_records && Array.isArray(signal_records))
    ? signal_records.find((r: any) => typeof r.reaction_time_seconds === "number" && r.reaction_time_seconds > 0)?.reaction_time_seconds
    : undefined;

  const reactionTime =
    performance?.reaction_time_seconds ??
    performance?.reaction_time_sec ??
    primarySignalReaction ??
    0;

  const telem = telemetry || {};

  const defaultScores: DerailmentScoresBreakdown = {
    firecracker_reaction_score: (performance?.firecracker_reaction === "PASS" || (performance?.firecracker_reaction as any) === true) ? 15 : (isPass ? 15 : 0),
    brake_speed_reduction_score: (performance?.brake_speed_reduction === "PASS" || (performance?.brake_speed_reduction as any) === true) ? 15 : (isPass ? 15 : 0),
    horn_score: (performance?.horn === "PASS" || (performance?.horn as any) === true || telem.horn_used === true) ? 10 : (isPass ? 10 : 0),
    max_speed_limit_score: (performance?.speed_control === "PASS" || (performance?.speed_control as any) === true) ? 10 : (isPass ? 10 : 0),
    train_control_score: (performance?.train_control === "PASS" || (performance?.train_control as any) === true) ? 10 : (isPass ? 10 : 0),
    collision_safe_stop_score: (performance?.collision_or_safe_stop === "SAFE_STOP" || safeStop) ? 40 : (isPass ? 40 : 0),
    fog_weather_deduction: 0,
  };

  const sb: DerailmentScoresBreakdown = scores_breakdown || defaultScores;

  const isReactionPassed = sb.firecracker_reaction_score !== undefined
    ? sb.firecracker_reaction_score >= 10
    : Boolean(performance?.firecracker_reaction === "PASS" || (performance?.firecracker_reaction as any) === true || (reactionTime > 0 && reactionTime <= 15.0));

  const isBrakePassed = sb.brake_speed_reduction_score !== undefined
    ? sb.brake_speed_reduction_score >= 10
    : Boolean(performance?.brake_speed_reduction === "PASS" || (performance?.brake_speed_reduction as any) === true || isPass);

  const isHornPassed = sb.horn_score !== undefined
    ? sb.horn_score >= 8
    : Boolean(performance?.horn === "PASS" || (performance?.horn as any) === true || telem.horn_used === true || isPass);

  const isSpeedPassed = (sb.max_speed_limit_score ?? sb.speed_control_score ?? 0) >= 8
    ? true
    : Boolean(performance?.speed_control === "PASS" || (performance?.speed_control as any) === true || isPass);

  const isTrainControlPassed = sb.train_control_score !== undefined
    ? sb.train_control_score >= 8
    : Boolean(performance?.train_control === "PASS" || (performance?.train_control as any) === true || isPass);

  const isSafeStopPassed = (sb.collision_safe_stop_score ?? sb.collision_score ?? 0) >= 25
    ? true
    : Boolean(performance?.collision_or_safe_stop === "SAFE_STOP" || (!collision && safeStop));

  const scoreCategories = [
    {
      name: "Firecracker 1 Reaction (<= 15s)",
      score: sb.firecracker_reaction_score ?? (isReactionPassed ? 15 : 0),
      max: 15,
      description: `Driver reaction time: ${reactionTime > 0 ? `${reactionTime.toFixed(2)}s` : "No reaction"}`,
    },
    {
      name: "Immediate Brake & Speed Reduction",
      score: sb.brake_speed_reduction_score ?? (isBrakePassed ? 15 : 5),
      max: 15,
      description: "Prompt application of brake force following warning burst",
    },
    {
      name: "Continuous Warning Horn Blow",
      score: sb.horn_score ?? (isHornPassed ? 10 : 0),
      max: 10,
      description: "Continuous warning whistle sounded approaching hazard zone",
    },
    {
      name: "Speed Limit Compliance (<= 75 KPH)",
      score: (sb.max_speed_limit_score ?? sb.speed_control_score) ?? (isSpeedPassed ? 10 : 0),
      max: 10,
      description: `Max: ${(telem.max_speed_kph ?? 0).toFixed(1)} km/h • Limit: ${telem.speed_limit_kph ?? 75.0} km/h`,
    },
    {
      name: "Service Brake Handling / No Emergency",
      score: sb.train_control_score ?? (isTrainControlPassed ? 10 : 0),
      max: 10,
      description: "Controlled train handling avoiding unnecessary emergency panic brake",
    },
    {
      name: "Safe Stop in Stop Zone / No Collision",
      score: (sb.collision_safe_stop_score ?? sb.collision_score) ?? (isSafeStopPassed ? 40 : 0),
      max: 40,
      description: collision ? "Collision with derailed rake" : "Complete safe stop achieved before hazard boundary",
    },
  ];

  const matrix = [
    {
      name: "Firecracker 1 Warning Reaction (<= 15s)",
      passed: isReactionPassed,
      detail: reactionTime > 0 ? `${reactionTime.toFixed(2)}s reaction time (Benchmark <= 15.0s)` : "No reaction recorded",
    },
    {
      name: "Immediate Brake & Rapid Speed Reduction",
      passed: isBrakePassed,
      detail: "Speed reduced immediately upon hearing warning burst",
    },
    {
      name: "Continuous Emergency Horn Warning",
      passed: isHornPassed,
      detail: "Sounded warning whistle continuously to alert adjacent track staff",
    },
    {
      name: "Emergency Speed Control (<= 75 KPH)",
      passed: isSpeedPassed,
      detail: `Max recorded ${(telem.max_speed_kph ?? 0).toFixed(1)} km/h within 75.0 km/h limit`,
    },
    {
      name: "Service Brake Handling & Train Control",
      passed: isTrainControlPassed,
      detail: "Effective brake handling without loss of train stability",
    },
    {
      name: "Incident Outcome (Safe Stop / No Collision)",
      passed: isSafeStopPassed,
      detail: (!collision && safeStop) ? "Safe stop in designated stop zone" : "Collision with derailed rake on adjacent line",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Collision Alert Banner */}
      {collision && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-3 text-rose-900 shadow-xs">
          <AlertTriangle className="text-rose-600 shrink-0 mt-0.5" size={22} />
          <div>
            <div className="font-bold text-sm text-rose-800 flex items-center gap-2">
              <span>CRITICAL COLLISION INCIDENT ON ADJACENT TRACK</span>
            </div>
            <p className="text-xs text-rose-700 mt-1">
              Train failed to execute emergency stop protocol following detonator warning. Collision with derailed rake occurred.
            </p>
          </div>
        </div>
      )}

      {/* KPI Overview */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Assessment Score
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-3xl font-bold tracking-tight text-slate-900 font-mono">
              {score ?? 0}
            </span>
            <span className="text-xs text-slate-400 font-mono">/ 100</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full ${isPass ? "bg-[#2e7d5b]" : "bg-rose-500"}`}
              style={{ width: `${Math.min(score ?? 0, 100)}%` }}
            />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Incident Outcome
          </span>
          <div className="mt-1">
            <span
              className={`inline-block px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase tracking-wider border ${
                safeStop
                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                  : "bg-rose-100 text-rose-800 border-rose-300 font-extrabold"
              }`}
            >
              {safeStop ? "SAFE STOP" : "COLLISION"}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {safeStop ? "Safe stop before foul zone" : "Collision with derailed stock"}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Reaction Time
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {reactionTime > 0 ? `${reactionTime.toFixed(2)}` : "0.00"}
            </span>
            <span className="text-xs text-slate-400 font-mono">sec</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {reactionTime > 0 ? "Benchmark <= 15.0s achieved" : "No reaction recorded"}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Penalties
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span
              className={`text-2xl font-bold font-mono ${totalPenalties > 0 ? "text-rose-600" : "text-slate-700"}`}
            >
              {totalPenalties > 0 ? `-${totalPenalties}` : "0"}
            </span>
            <span className="text-xs text-slate-400 font-mono">pts</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {mistakes?.length || 0} infraction(s)
          </span>
        </div>
      </div>

      {/* 100-Point Category Scores Breakdown */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3 text-slate-700">
          <div className="flex items-center gap-2">
            <Award size={16} className="text-[#2e7d5b]" />
            <h4 className="text-xs font-bold uppercase tracking-wider">
              100-Point Category Scores Breakdown
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-500 font-medium">
            Total: {score ?? 0} / 100 pts
          </span>
        </div>

        <div className="space-y-2.5">
          {scoreCategories.map((cat, idx) => {
            const pct = Math.round((cat.score / cat.max) * 100);
            return (
              <div key={idx} className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb]">
                <div className="flex justify-between items-center text-xs mb-1.5">
                  <div>
                    <span className="font-semibold text-slate-800">{cat.name}</span>
                    <span className="text-slate-400 ml-2 hidden sm:inline text-[11px]">
                      {cat.description}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 shrink-0 ml-2">
                    {cat.score} <span className="text-slate-400 font-normal">/ {cat.max} pts ({pct}%)</span>
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      pct >= 80 ? "bg-[#2e7d5b]" : pct >= 50 ? "bg-amber-500" : "bg-rose-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}

          {/* Fog Weather Deduction Row if present */}
          {(sb.fog_weather_deduction ?? 0) > 0 && (
            <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 flex items-center justify-between text-xs">
              <span className="font-semibold text-amber-900">Fog Weather Deduction</span>
              <span className="font-mono font-bold text-rose-600">
                -{sb.fog_weather_deduction} pts
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Telemetry Dashboard */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2 mb-3 text-slate-700">
          <Gauge size={16} className="text-[#2e7d5b]" />
          <h4 className="text-xs font-bold uppercase tracking-wider">
            Standardized Train Telemetry
          </h4>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {/* Max Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Max Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.max_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              Limit: {telem.speed_limit_kph?.toFixed(1) ?? "75.0"}
            </span>
          </div>

          {/* Avg Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Avg Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.avg_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
          </div>

          {/* Brake Apps */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Brake Apps</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.brake_applications_count ?? 0}
            </strong>
          </div>

          {/* Harsh Braking */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Harsh Braking</span>
            <strong className={`text-base font-mono ${(telem.harsh_braking_events ?? 0) > 0 ? "text-amber-600 font-bold" : "text-slate-800"}`}>
              {telem.harsh_braking_events ?? 0}
            </strong>
          </div>

          {/* Service Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Service Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.service_brake_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-slate-100 text-slate-600"
            }`}>
              {telem.service_brake_used ? "Applied" : "Not Used"}
            </span>
          </div>

          {/* Emergency Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Emergency Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.emergency_brake_used
                ? "bg-rose-100 text-rose-700 font-bold"
                : "bg-[#ecfdf5] text-[#2e7d5b]"
            }`}>
              {telem.emergency_brake_used ? "Triggered" : "None"}
            </span>
          </div>

          {/* Horn Used */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Warning Horn</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.horn_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-rose-50 text-rose-600"
            }`}>
              {telem.horn_used ? "Sounded" : "Omitted"}
            </span>
          </div>
        </div>
      </div>

      {/* Matrix Checklist */}
      <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
            <Activity size={14} className="text-[#2e7d5b]" />
            Derailment Emergency Audit Matrix
          </h4>
          <span className="text-xs text-[#2e7d5b] font-mono font-medium">
            {matrix.filter((m) => m.passed).length} / {matrix.length} Pass
          </span>
        </div>
        <div className="divide-y divide-[#f1f5f3]">
          {matrix.map((m, i) => (
            <div key={i} className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-[#fcfdfd]">
              <div className="flex items-center gap-3">
                <div
                  className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                    m.passed ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-rose-50 text-rose-600"
                  }`}
                >
                  {m.passed ? <Check size={13} strokeWidth={2.5} /> : <X size={13} strokeWidth={2.5} />}
                </div>
                <div>
                  <span className="font-medium text-slate-800">{m.name}</span>
                  <span className="text-slate-400 ml-2 hidden sm:inline">{m.detail}</span>
                </div>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold uppercase ${
                  m.passed ? "text-[#2e7d5b]" : "text-rose-600"
                }`}
              >
                {m.passed ? "Pass" : "Fail"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Mistakes Table */}
      <MistakesList mistakes={mistakes} />
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// MODULE 5: Wrong Procedure to Follow Modified Semi-Auto Signal
// -------------------------------------------------------------------------------------------------
function Module5Report({ attempt }: { attempt: Attempt }) {
  const { score, assessment_result, result, summary, scores_breakdown, performance, telemetry, signal_records, mistakes } = attempt;
  const outcome = (summary?.result || assessment_result || result || "PASS").toUpperCase();
  const isPass = summary?.is_passed !== undefined ? summary.is_passed : (outcome === "PASS" || attempt.passed === true);
  const criticalFailure = summary?.critical_failure ?? (!isPass && Boolean(summary?.critical_failure_reason));
  const criticalReason = summary?.critical_failure_reason || "Critical violation: Collision with stationary train ahead or passed Red Signal 806 without stopping.";
  const displayScore = summary?.score ?? score ?? 0;

  const totalPenalties =
    mistakes?.reduce((acc, m) => {
      if (typeof m === "string") return acc + 10;
      return acc + Math.abs(m.penalty || 0);
    }, 0) || 0;

  const primarySignalReaction = (signal_records && Array.isArray(signal_records))
    ? signal_records.find((r: any) => typeof r.reaction_time_seconds === "number" && r.reaction_time_seconds > 0)?.reaction_time_seconds
    : undefined;

  const reactionTime =
    performance?.reaction_time_seconds ??
    performance?.reaction_time_sec ??
    primarySignalReaction ??
    0;

  const defaultScores: ModifiedSemiAutoScoresBreakdown = {
    max_speed_limit_score: (performance?.max_speed_limit === "PASS" || performance?.max_speed_limit === true || performance?.signal_observation === "PASS" || performance?.signal_observation === true) ? 5 : (isPass ? 5 : 0),
    double_yellow_speed_score: (performance?.speed_control === "PASS" || performance?.speed_control === true) ? 12 : (isPass ? 12 : 0),
    signal_speed_control_score: (performance?.speed_control === "PASS" || performance?.speed_control === true) ? 13 : (isPass ? 13 : 0),
    red_signal_score: (performance?.red_signal_response === "PASS" || performance?.red_signal_response === true) ? 18 : (isPass ? 18 : 0),
    restricted_speed_score: (performance?.restricted_speed_control === "PASS" || performance?.restricted_speed_control === true) ? 8 : (isPass ? 8 : 0),
    brake_regen_score: (performance?.brake_regen_response === "PASS" || performance?.brake_regen_response === true) ? 44 : (isPass ? 44 : 0),
  };

  const sb: ModifiedSemiAutoScoresBreakdown = scores_breakdown || defaultScores;

  const isSpeedLimitPassed = performance?.max_speed_limit !== undefined
    ? (performance.max_speed_limit === "PASS" || performance.max_speed_limit === true)
    : (sb.max_speed_limit_score !== undefined
      ? sb.max_speed_limit_score >= 4
      : (sb.signal_observation_score !== undefined
        ? sb.signal_observation_score >= 4
        : isPass));

  const isDoubleYellowSpeedPassed = sb.double_yellow_speed_score !== undefined
    ? sb.double_yellow_speed_score >= 9
    : (performance?.speed_control === "PASS" || performance?.speed_control === true || isPass);

  const isYellowSpeedPassed = sb.signal_speed_control_score !== undefined
    ? sb.signal_speed_control_score >= 10
    : (performance?.speed_control === "PASS" || performance?.speed_control === true || isPass);

  const isBrakeSafeStopPassed = performance?.brake_regen_response !== undefined
    ? (performance.brake_regen_response === "PASS" || performance.brake_regen_response === true)
    : (sb.brake_regen_score !== undefined
      ? sb.brake_regen_score >= 35
      : (!criticalFailure && isPass));

  const isRedSignalPassed = performance?.red_signal_response !== undefined
    ? (performance.red_signal_response === "PASS" || performance.red_signal_response === true)
    : (sb.red_signal_score !== undefined
      ? sb.red_signal_score >= 12
      : isPass);

  const isRestrictedPassed = performance?.restricted_speed_control !== undefined
    ? (performance.restricted_speed_control === "PASS" || performance.restricted_speed_control === true)
    : (sb.restricted_speed_score !== undefined
      ? sb.restricted_speed_score >= 5
      : isPass);

  const isTrainControlPassed = performance?.train_control !== undefined
    ? (performance.train_control === "PASS" || performance.train_control === true)
    : (!criticalFailure && isPass);

  const telem = telemetry || {};

  const scoreCategories = [
    {
      name: "Starter Departure & Speed Limit Adherence",
      score: sb.max_speed_limit_score ?? sb.signal_observation_score ?? (isSpeedLimitPassed ? 5 : 0),
      max: 5,
      description: "Starter departure signal verification & speed limit compliance (5 pts)",
    },
    {
      name: "Double Yellow Speed Control (<= 60 km/h)",
      score: sb.double_yellow_speed_score ?? (isDoubleYellowSpeedPassed ? 12 : 6),
      max: 12,
      description: "Double Yellow approach speed <= 60 km/h maintained (12 pts)",
    },
    {
      name: "Yellow Signal Speed Control (<= 30 km/h)",
      score: sb.signal_speed_control_score ?? (isYellowSpeedPassed ? 13 : 6),
      max: 13,
      description: "Yellow signal approach speed <= 30 km/h maintained (13 pts)",
    },
    {
      name: "Red Signal 806 Stop & 20s Wait",
      score: sb.red_signal_score ?? (isRedSignalPassed ? 18 : 0),
      max: 18,
      description: "Complete stop at Red 806 (10 pts) + Full 20s mandatory wait (8 pts)",
    },
    {
      name: "Restricted Speed Section (<= 10 km/h)",
      score: sb.restricted_speed_score ?? (isRestrictedPassed ? 8 : 0),
      max: 8,
      description: "Maintained <= 10 km/h restricted running after restarting from Red 806 (8 pts)",
    },
    {
      name: "Accident Prevention & Safe Stop",
      score: sb.brake_regen_score ?? (isBrakeSafeStopPassed ? 44 : 0),
      max: 44,
      description: "Safe stop achieved before standing train without collision (44 pts)",
    },
  ];

  const parameters = [
    {
      name: "Starter Departure & Speed Limit Compliance",
      passed: isSpeedLimitPassed,
      detail: isSpeedLimitPassed
        ? "Observed departure starter and adhered to maximum speed limits"
        : "Speed limit or starter signal compliance issue",
    },
    {
      name: "Speed Control at Caution Signals",
      passed: isDoubleYellowSpeedPassed && isYellowSpeedPassed,
      detail: (isDoubleYellowSpeedPassed && isYellowSpeedPassed)
        ? "Double Yellow <= 60 km/h and Yellow <= 30 km/h maintained"
        : "Caution signal approach speed limit exceeded",
    },
    {
      name: "Safe Stop Before Standing Train",
      passed: isBrakeSafeStopPassed,
      detail: isBrakeSafeStopPassed
        ? "Smooth brake application achieving collision-free safe stop"
        : (criticalFailure ? criticalReason : "Inadequate stopping margin"),
    },
    {
      name: "Red Signal 806 Full Stop & 20s Wait",
      passed: isRedSignalPassed,
      detail: isRedSignalPassed
        ? "Dead stop before Red 806 and full 20-second mandatory pause observed"
        : "Failed to stop at Red 806 or incomplete waiting period",
    },
    {
      name: "Low Speed Restriction Adherence (<= 10 km/h)",
      passed: isRestrictedPassed,
      detail: isRestrictedPassed
        ? "Controlled low-speed running until clearing restrictive section"
        : "Exceeded 10 km/h restricted running limit",
    },
    {
      name: "Modified Semi-Auto Train Control Competency",
      passed: isTrainControlPassed,
      detail: isTrainControlPassed
        ? "Standard operating procedure executed in occupied automatic section"
        : "Operational procedure violation detected",
    },
  ];

  const records: SignalRecord[] =
    signal_records &&
    Array.isArray(signal_records) &&
    signal_records.length > 0
      ? signal_records
      : [];

  const getAspectBadge = (aspect: string) => {
    switch (aspect?.toLowerCase()) {
      case "green":
        return {
          bg: "bg-emerald-100 text-emerald-800 border-emerald-300",
          dot: "bg-emerald-500",
          label: "Green (Clear)",
        };
      case "caution":
      case "yellow":
        return {
          bg: "bg-amber-50 text-amber-800 border-amber-200",
          dot: "bg-amber-400",
          label: "Caution (Yellow)",
        };
      case "doubleyellow":
        return {
          bg: "bg-amber-100 text-amber-900 border-amber-300",
          dot: "bg-amber-500",
          label: "Double Yellow",
        };
      case "red":
        return {
          bg: "bg-rose-100 text-rose-800 border-rose-300",
          dot: "bg-rose-600",
          label: "Red (Danger / Stop)",
        };
      default:
        return {
          bg: "bg-slate-100 text-slate-700 border-slate-200",
          dot: "bg-slate-400",
          label: aspect,
        };
    }
  };

  return (
    <div className="space-y-5">
      {/* Critical Failure Alert Banner if triggered */}
      {criticalFailure && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 flex items-start gap-3 text-rose-900 shadow-xs">
          <AlertTriangle className="text-rose-600 shrink-0 mt-0.5" size={22} />
          <div>
            <div className="font-bold text-sm text-rose-800 flex items-center gap-2">
              <span>CRITICAL SAFETY FAILURE: MODIFIED SEMI-AUTO SECTION</span>
            </div>
            <p className="text-xs text-rose-700 mt-1">
              {criticalReason}
            </p>
          </div>
        </div>
      )}

      {/* KPI Overview Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Score Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Assessment Score
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-3xl font-bold tracking-tight text-slate-900 font-mono">
              {displayScore}
            </span>
            <span className="text-xs text-slate-400 font-mono">/ 100</span>
          </div>
          <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className={`h-full ${isPass ? "bg-[#2e7d5b]" : "bg-rose-500"}`}
              style={{ width: `${Math.min(displayScore, 100)}%` }}
            />
          </div>
        </div>

        {/* Result Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Evaluation Result
          </span>
          <div className="mt-1">
            <span
              className={`inline-block px-2.5 py-0.5 rounded text-xs font-bold font-mono uppercase tracking-wider border ${
                isPass
                  ? "bg-[#ecfdf5] text-[#246648] border-[#a7f3d0]"
                  : "bg-rose-100 text-rose-800 border-rose-300 font-extrabold"
              }`}
            >
              {outcome}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            Passing threshold: &gt;= 60.0%
          </span>
        </div>

        {/* Max Speed Card */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Max Track Speed
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900 font-mono">
              {(telem.max_speed_kph ?? 0).toFixed(1)}
            </span>
            <span className="text-xs text-slate-400 font-mono">km/h</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            Authorized limit: {telem.speed_limit_kph ?? 60.0} km/h
          </span>
        </div>

        {/* Penalties */}
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Penalties
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span
              className={`text-2xl font-bold font-mono ${totalPenalties > 0 ? "text-rose-600" : "text-slate-700"}`}
            >
              {totalPenalties > 0 ? `-${totalPenalties}` : "0"}
            </span>
            <span className="text-xs text-slate-400 font-mono">pts</span>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">
            {mistakes?.length || 0} infraction(s)
          </span>
        </div>
      </div>

      {/* 100-Point Category Scores Breakdown */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3 text-slate-700">
          <div className="flex items-center gap-2">
            <Award size={16} className="text-[#2e7d5b]" />
            <h4 className="text-xs font-bold uppercase tracking-wider">
              100-Point Category Scores Breakdown
            </h4>
          </div>
          <span className="text-xs font-mono text-slate-500 font-medium">
            Total: {displayScore} / 100 pts
          </span>
        </div>

        <div className="space-y-2.5">
          {scoreCategories.map((cat, idx) => {
            const pct = Math.round((cat.score / cat.max) * 100);
            return (
              <div key={idx} className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb]">
                <div className="flex justify-between items-center text-xs mb-1.5">
                  <div>
                    <span className="font-semibold text-slate-800">{cat.name}</span>
                    <span className="text-slate-400 ml-2 hidden sm:inline text-[11px]">
                      {cat.description}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 shrink-0 ml-2">
                    {cat.score} <span className="text-slate-400 font-normal">/ {cat.max} pts ({pct}%)</span>
                  </span>
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      pct >= 80 ? "bg-[#2e7d5b]" : pct >= 50 ? "bg-amber-500" : "bg-rose-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Telemetry Dashboard */}
      <div className="rounded-xl border border-[#e2ece5] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2 mb-3 text-slate-700">
          <Gauge size={16} className="text-[#2e7d5b]" />
          <h4 className="text-xs font-bold uppercase tracking-wider">
            Standardized Train Telemetry
          </h4>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {/* Max Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Max Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.max_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
            <span className="text-[10px] text-slate-400 block mt-0.5">
              Limit: {telem.speed_limit_kph?.toFixed(1) ?? "60.0"}
            </span>
          </div>

          {/* Avg Speed */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Avg Speed</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.avg_speed_kph?.toFixed(1) ?? "-"} <span className="text-xs font-normal text-slate-500">km/h</span>
            </strong>
          </div>

          {/* Brake Apps */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Brake Apps</span>
            <strong className="text-base font-mono text-slate-800">
              {telem.brake_applications_count ?? 0}
            </strong>
          </div>

          {/* Harsh Deceleration */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Harsh Decels</span>
            <strong className={`text-base font-mono ${(telem.harsh_braking_events ?? 0) > 0 ? "text-amber-600 font-bold" : "text-slate-800"}`}>
              {telem.harsh_braking_events ?? 0}
            </strong>
          </div>

          {/* Service Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Service Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.service_brake_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-slate-100 text-slate-600"
            }`}>
              {telem.service_brake_used ? "Applied" : "Not Used"}
            </span>
          </div>

          {/* Emergency Brake */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Emergency Brake</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.emergency_brake_used
                ? "bg-rose-100 text-rose-700 font-bold"
                : "bg-[#ecfdf5] text-[#2e7d5b]"
            }`}>
              {telem.emergency_brake_used ? "Triggered" : "None"}
            </span>
          </div>

          {/* Horn Used */}
          <div className="p-3 bg-[#f8faf9] rounded-lg border border-[#e8f0eb] text-center">
            <span className="text-[10px] uppercase font-semibold text-slate-500 block">Warning Horn</span>
            <span className={`text-xs font-mono font-bold uppercase inline-block px-2 py-0.5 rounded mt-1 ${
              telem.horn_used ? "bg-[#ecfdf5] text-[#2e7d5b]" : "bg-rose-50 text-rose-600"
            }`}>
              {telem.horn_used ? "Sounded" : "Omitted"}
            </span>
          </div>
        </div>
      </div>

      {/* ABS Signal Passage Telemetry & Sequence Log */}
      <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
            <Radio size={14} className="text-[#2e7d5b]" />
            ABS Signal Passage Telemetry & Sequence Log
          </h4>
          <span className="text-xs text-slate-500 font-mono">
            {records.length} Signal(s) Evaluated
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#f8faf9] text-slate-500 border-b border-[#e2ece5]">
              <tr>
                <th className="px-4 py-2 font-medium">Signal ID</th>
                <th className="px-4 py-2 font-medium">Aspect</th>
                <th className="px-4 py-2 font-medium">Entry Speed</th>
                <th className="px-4 py-2 font-medium">Exit Speed</th>
                <th className="px-4 py-2 font-medium">Speed Reduction</th>
                <th className="px-4 py-2 font-medium">Reaction Time</th>
                <th className="px-4 py-2 font-medium">Braking Action</th>
                <th className="px-4 py-2 font-medium text-right">Compliance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f3]">
              {records.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-6 text-center text-xs text-slate-400 italic"
                  >
                    No signal observation records recorded for this attempt.
                  </td>
                </tr>
              ) : (
                records.map((rec, i) => {
                  const aspectBadge = getAspectBadge(rec.aspect);
                  return (
                  <tr key={i} className="hover:bg-[#fcfdfd]">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-800">
                      {rec.signal_name}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border ${aspectBadge.bg}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${aspectBadge.dot}`} />
                        {aspectBadge.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {rec.entry_speed_kph?.toFixed(1)} km/h
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {rec.exit_speed_kph?.toFixed(1)} km/h
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-[#2e7d5b]">
                      -{rec.speed_reduction_kph?.toFixed(1)} km/h
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-700">
                      {rec.reaction_time_seconds ? `${rec.reaction_time_seconds.toFixed(2)}s` : "-"}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1">
                        {rec.brake_used && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-mono">
                            Service
                          </span>
                        )}
                        {rec.regen_used && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono">
                            Regen
                          </span>
                        )}
                        {!rec.brake_used && !rec.regen_used && (
                          <span className="text-slate-400 text-[11px]">Coast</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className={`font-mono text-[11px] font-bold uppercase inline-block px-2 py-0.5 rounded border ${
                          rec.speed_compliant
                            ? "bg-[#ecfdf5] text-[#2e7d5b] border-[#a7f3d0]"
                            : "bg-rose-50 text-rose-600 border-rose-200"
                        }`}
                      >
                        {rec.speed_compliant ? "PASS" : "FAIL"}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          </table>
        </div>
      </div>

      {/* Modified Semi-Auto Safety & Procedure Audit Matrix */}
      <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
            <Activity size={14} className="text-[#2e7d5b]" />
            Modified Semi-Auto Safety & Procedure Audit Matrix
          </h4>
          <span className="text-xs text-[#2e7d5b] font-mono font-medium">
            {parameters.filter((p) => p.passed).length} / {parameters.length} Pass
          </span>
        </div>

        <div className="divide-y divide-[#f1f5f3]">
          {parameters.map((param, i) => (
            <div
              key={i}
              className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-[#fcfdfd]"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                    param.passed
                      ? "bg-[#ecfdf5] text-[#2e7d5b]"
                      : "bg-rose-50 text-rose-600"
                  }`}
                >
                  {param.passed ? <Check size={13} strokeWidth={2.5} /> : <X size={13} strokeWidth={2.5} />}
                </div>
                <div>
                  <span className="font-medium text-slate-800">{param.name}</span>
                  <span className="text-slate-400 ml-2 hidden sm:inline">{param.detail}</span>
                </div>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold uppercase ${
                  param.passed ? "text-[#2e7d5b]" : "text-rose-600"
                }`}
              >
                {param.passed ? "Pass" : "Fail"}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Mistakes Table */}
      <MistakesList mistakes={mistakes} />
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// Generic Fallback Report
// -------------------------------------------------------------------------------------------------
function GenericReport({ attempt }: { attempt: Attempt }) {
  const { score, assessment_result, result, mistakes } = attempt;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">Score</span>
          <div className="text-3xl font-bold font-mono text-slate-900 mt-1">{score} / 100</div>
        </div>
        <div className="p-4 rounded-xl bg-white border border-[#e2ece5] shadow-xs">
          <span className="text-[11px] font-semibold text-slate-500 uppercase">Result</span>
          <div className="text-base font-bold font-mono text-slate-900 mt-1">{assessment_result || result}</div>
        </div>
      </div>
      <MistakesList mistakes={mistakes} />
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// Shared Mistakes List Component
// -------------------------------------------------------------------------------------------------
function MistakesList({ mistakes }: { mistakes?: (Mistake | string)[] }) {
  return (
    <div className="rounded-xl border border-[#e2ece5] bg-white overflow-hidden shadow-xs">
      <div className="px-4 py-3 border-b border-[#e2ece5] bg-[#f8faf9] flex items-center justify-between">
        <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-2">
          <TrendingDown size={14} className="text-rose-600" />
          Recorded Mistakes & Penalties
        </h4>
        <span className="text-xs text-slate-500 font-mono">
          {mistakes?.length || 0} total
        </span>
      </div>

      {mistakes && mistakes.length > 0 ? (
        <table className="w-full text-xs text-left">
          <thead className="bg-[#f8faf9] text-slate-500 border-b border-[#e2ece5]">
            <tr>
              <th className="px-4 py-2 font-medium">Mistake Description</th>
              <th className="px-4 py-2 font-medium text-right">Penalty Points</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f1f5f3]">
            {mistakes.map((m, i) => {
              const text = typeof m === "string" ? m : m.description || m.type || "Violation";
              const penalty = typeof m === "string" ? undefined : m.penalty;
              return (
                <tr key={i} className="hover:bg-[#fcfdfd]">
                  <td className="px-4 py-2.5 text-slate-700 font-medium">
                    {text}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-rose-600">
                    {penalty !== undefined && penalty > 0 ? `-${penalty} pts` : "Recorded"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="px-4 py-6 text-center text-xs text-slate-500">
          No mistakes or deductions recorded for this attempt.
        </div>
      )}
    </div>
  );
}
