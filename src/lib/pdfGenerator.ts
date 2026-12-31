import { jsPDF } from "jspdf";
import { Attempt, Mistake, SPADScoresBreakdown, RearCollisionScoresBreakdown, SignalRecord, DerailmentScoresBreakdown, LCGateScoresBreakdown, ModifiedSemiAutoScoresBreakdown } from "@/types";
import {
  formatPdfVisitedSummary,
  formatTimeSpentLabel,
  getDisplayObjectVisits,
  resolveVisitedObjectLabel,
} from "@/lib/equipmentName";

export function generateAttemptPdfDoc(attempt: Attempt) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Top Soft Green Header Banner
  doc.setFillColor(46, 125, 91); // #2e7d5b
  doc.rect(0, 0, pageWidth, 35, "F");

  // Title
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("Itarsi VR", 15, 18);

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(209, 250, 229); // #d1fae5
  doc.text("Assessment & Evaluation Report", 15, 26);

  // Result Badge in Header
  const rawStatus = (attempt.attempt_status || "").toLowerCase();
  const rawResult = (attempt.assessment_result || attempt.result || "").toUpperCase();
  const isRunning =
    rawStatus === "running" ||
    rawStatus === "attempting" ||
    rawStatus === "in_progress" ||
    rawResult === "IN PROGRESS" ||
    rawResult === "IN_PROGRESS" ||
    rawResult === "RUNNING";

  const outcome = isRunning ? "IN PROGRESS" : (rawResult || "PASS");
  const isPass = outcome === "PASS";
  const badgeX = pageWidth - 55;
  doc.setFillColor(
    isRunning ? 254 : isPass ? 236 : 254,
    isRunning ? 243 : isPass ? 253 : 242,
    isRunning ? 199 : isPass ? 245 : 242
  );
  doc.roundedRect(badgeX, 11, 40, 13, 2, 2, "F");
  doc.setTextColor(
    isRunning ? 180 : isPass ? 36 : 220,
    isRunning ? 83 : isPass ? 102 : 38,
    isRunning ? 9 : isPass ? 72 : 38
  );
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.text(outcome, badgeX + 20, 19.5, { align: "center" });

  // Candidate Information Section
  let y = 48;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text("Attempt Overview", 15, y);

  y += 5;
  const infoRows = [
    ["Attempt ID", `#${attempt.id}`],
    ["Crew ID", attempt.user_email || "-"],
    ["Name", attempt.user_name || "-"],
    ["Headquarters", attempt.user_division || "-"],
    ["Designation", attempt.user_designation || "-"],
    ["Module", `${attempt.module_name || `Module ${attempt.module_id}`}`],
    ["Status", isRunning ? "In Progress (Active)" : (attempt.attempt_status || "Completed")],
    [
      "Timestamp",
      attempt.started_at ? new Date(attempt.started_at).toLocaleString() : "-",
    ],
  ];

  const rowH = 6.5;
  infoRows.forEach(([label, value], i) => {
    if (i % 2 === 0) {
      doc.setFillColor(248, 250, 249);
      doc.rect(15, y - 4.5, pageWidth - 30, rowH, "F");
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(label, 20, y);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(value, 75, y);

    y += rowH;
  });

  // KPI Score Box
  y += 5;
  doc.setFillColor(248, 250, 249);
  doc.setDrawColor(226, 236, 229);
  doc.roundedRect(15, y, pageWidth - 30, 18, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(46, 125, 91);
  doc.text("TOTAL SCORE / MARKS", 22, y + 7);

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(isRunning ? "-- / 100" : `${attempt.totalMarks ?? attempt.score ?? 0} / ${attempt.maxMarks ?? 100}`, 22, y + 14);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(46, 125, 91);
  doc.text("PERCENTAGE", pageWidth - 80, y + 7);

  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(isRunning ? "--" : `${(attempt.percentage ?? attempt.score ?? 0).toFixed(1)}%`, pageWidth - 80, y + 14);

  y += 24;

  const modNameLower = (attempt.module_name || "").toLowerCase();
  const isItarsiModule =
    modNameLower.includes("interior") ||
    modNameLower.includes("exterior") ||
    modNameLower.includes("starting procedure") ||
    modNameLower.includes("node information") ||
    modNameLower.includes("machine room");

  if (isRunning) {
    doc.setFillColor(254, 243, 199);
    doc.roundedRect(15, y, pageWidth - 30, 20, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(146, 64, 14);
    doc.text("Simulation In Progress", 20, y + 7);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text("Real-time telemetry, speed compliance, signal observations, and performance marks will populate upon submission.", 20, y + 14);
  } else if (
    isItarsiModule ||
    (attempt.object_visits && attempt.object_visits.length > 0) ||
    (attempt.module_sessions && attempt.module_sessions.length > 0)
  ) {
    renderGenericPdf(doc, attempt, y, pageWidth, pageHeight);
  } else if (attempt.module_id === 1) {
    // Module 1: SPAD
    renderModule1Pdf(doc, attempt, y, pageWidth);
  } else if (attempt.module_id === 2) {
    // Module 2: Accident at LC Gate
    renderModule2Pdf(doc, attempt, y, pageWidth);
  } else if (attempt.module_id === 3) {
    // Module 3: Rear Collision in Automatic Section
    renderModule3Pdf(doc, attempt, y, pageWidth);
  } else if (attempt.module_id === 4) {
    // Module 4: Derailment on Adjacent Line
    renderModule4Pdf(doc, attempt, y, pageWidth);
  } else if (attempt.module_id === 5) {
    // Module 5: Wrong Procedure to Follow Modified Semi-Auto Signal
    renderModule5Pdf(doc, attempt, y, pageWidth);
  } else {
    renderGenericPdf(doc, attempt, y, pageWidth, pageHeight);
  }

  // Footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    const footerY = pageHeight - 10;
    doc.setDrawColor(226, 236, 229);
    doc.line(15, footerY - 4, pageWidth - 15, footerY - 4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text("Itarsi VR • Maharshi Industries Pvt. Ltd.", 15, footerY);
    doc.text(
      totalPages > 1
        ? `Generated: ${new Date().toLocaleDateString()} • Page ${page} of ${totalPages}`
        : `Generated: ${new Date().toLocaleDateString()}`,
      pageWidth - 15,
      footerY,
      { align: "right" },
    );
  }

  return doc;
}

export function generateAttemptPdf(attempt: Attempt) {
  const doc = generateAttemptPdfDoc(attempt);
  doc.save(`attempt_report_${attempt.id}_module_${attempt.module_id}.pdf`);
}

function renderModule1Pdf(doc: jsPDF, attempt: Attempt, startY: number, pageWidth: number) {
  let y = startY;
  const { performance, telemetry, scores_breakdown, signal_records, mistakes } = attempt;
  const outcome = (attempt.assessment_result || attempt.result || "").toUpperCase();
  const isPass = outcome === "PASS" || attempt.passed === true;
  const isSpad = outcome.includes("SPAD") || performance?.twb_home_signal_stop === false;

  const telem = telemetry || {};

  const primarySignalReaction = (signal_records && Array.isArray(signal_records))
    ? signal_records.find((r: any) => typeof r.reaction_time_seconds === "number" && r.reaction_time_seconds > 0)?.reaction_time_seconds
    : undefined;

  const reactionTime =
    performance?.reaction_time_seconds ??
    performance?.reaction_time_sec ??
    primarySignalReaction ??
    0;

  // Standardized Telemetry box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(15, y, pageWidth - 30, 16, 1, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Max Speed: ${telem.max_speed_kph !== undefined ? telem.max_speed_kph.toFixed(1) : "-"} km/h (Limit: ${telem.speed_limit_kph ?? 75.0} km/h)`, 20, y + 5.5);
  doc.text(`Avg Speed: ${telem.avg_speed_kph !== undefined ? telem.avg_speed_kph.toFixed(1) : "-"} km/h`, 95, y + 5.5);
  doc.text(`Brake Apps: ${telem.brake_applications_count ?? 0}`, 145, y + 5.5);
  doc.text(`Service Brake: ${telem.service_brake_used ? "YES" : "NO"}`, 20, y + 11.5);
  doc.text(`Emergency Brake: ${telem.emergency_brake_used ? "YES" : "NO"}`, 65, y + 11.5);
  doc.text(`Horn Blow: ${telem.horn_used ? "YES" : "NO"}`, 110, y + 11.5);
  doc.text(`Harsh Brakes: ${telem.harsh_braking_events ?? 0}`, 155, y + 11.5);
  y += 22;

  // 100-Point Category Scores Breakdown
  const defaultScores = {
    yellow_recognition_score: (performance?.yellow_recognition === true || (performance?.yellow_recognition as any) === "PASS" || (performance?.signal_observation as any) === "PASS") ? 15 : (isPass ? 15 : 0),
    horn_usage_score: (performance?.horn_usage === true || (performance?.horn as any) === true || (performance?.horn as any) === "PASS" || telem.horn_used === true) ? 10 : (isPass ? 10 : 0),
    reaction_time_score: reactionTime > 0 ? (reactionTime <= 12.0 ? 15 : 5) : (isPass ? 15 : 0),
    max_speed_limit_score: (performance?.speed_control === true || (performance?.speed_control as any) === "PASS") ? 10 : (isPass ? 10 : 0),
    yellow_speed_control_score: (performance?.speed_control === true || (performance?.speed_control as any) === "PASS") ? 10 : (isPass ? 10 : 0),
    braking_control_score: (performance?.braking_control === true || (performance?.braking_control as any) === "PASS") ? 15 : (isPass ? 15 : 0),
    red_signal_stop_score: (performance?.twb_home_signal_stop ?? !isSpad) ? 25 : (isPass ? 25 : 0),
  };

  const sb: SPADScoresBreakdown = scores_breakdown || defaultScores;

  const scoreRows = [
    { name: "Yellow Signal Recognition", status: `${sb.yellow_recognition_score ?? 0} / 15 pts` },
    { name: "Horn Blow in Whistle Zone", status: `${sb.horn_usage_score ?? 0} / 10 pts` },
    { name: `Driver Reaction Time (${reactionTime > 0 ? `${reactionTime.toFixed(2)}s, <=12.0s` : "<= 12.0s"})`, status: `${sb.reaction_time_score ?? 0} / 15 pts` },
    { name: "Speed Limit Compliance (<= 75 KPH)", status: `${sb.max_speed_limit_score ?? 0} / 10 pts` },
    { name: "Deceleration After Yellow (<= 30 KPH)", status: `${sb.yellow_speed_control_score ?? 0} / 10 pts` },
    { name: "Smooth Braking Control", status: `${sb.braking_control_score ?? 0} / 15 pts` },
    { name: "Stop Before Red Signal / No SPAD", status: `${sb.red_signal_stop_score ?? 0} / 25 pts` },
  ];

  renderTable(doc, "Module 1 Category Score Matrix (100 Points)", scoreRows, y, pageWidth);
  y += 55;

  // Signal records
  const records: SignalRecord[] = Array.isArray(signal_records) ? signal_records : [];
  if (records.length > 0) {
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10.5);
    doc.setFont("helvetica", "bold");
    doc.text("Signal Observation & Sequence Log", 15, y);
    y += 4;

    doc.setFillColor(236, 253, 245);
    doc.rect(15, y, pageWidth - 30, 6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(36, 102, 72);
    doc.text("Signal Name", 20, y + 4.2);
    doc.text("Aspect", 65, y + 4.2);
    doc.text("Entry Spd", 95, y + 4.2);
    doc.text("Exit Spd", 125, y + 4.2);
    doc.text("Reduction", 150, y + 4.2);
    doc.text("Compliance", pageWidth - 35, y + 4.2);

    y += 6;
    records.forEach((r, idx) => {
      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 249);
        doc.rect(15, y, pageWidth - 30, 5.5, "F");
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text(r.signal_name, 20, y + 3.8);
      doc.text(r.aspect, 65, y + 3.8);
      doc.text(`${(r.entry_speed_kph ?? 0).toFixed(1)} kph`, 95, y + 3.8);
      doc.text(`${(r.exit_speed_kph ?? 0).toFixed(1)} kph`, 125, y + 3.8);
      doc.text(`-${(r.speed_reduction_kph ?? 0).toFixed(1)} kph`, 150, y + 3.8);

      doc.setFont("helvetica", "bold");
      doc.setTextColor(r.speed_compliant ? 46 : 220, r.speed_compliant ? 125 : 38, r.speed_compliant ? 91 : 38);
      doc.text(r.speed_compliant ? "PASS" : "FAIL", pageWidth - 35, y + 3.8);
      y += 5.5;
    });
    y += 6;
  }

  renderMistakes(doc, mistakes, y, pageWidth);
}

function renderModule2Pdf(doc: jsPDF, attempt: Attempt, startY: number, pageWidth: number) {
  let y = startY;
  const { performance, telemetry, scores_breakdown, signal_records, mistakes } = attempt;
  const outcome = (attempt.assessment_result || attempt.result || "PASS").toUpperCase();
  const isPass = outcome === "PASS" || attempt.passed === true;

  const telem = telemetry || {};
  const effectiveSpeedLimit =
    telem.speed_limit_kph && telem.speed_limit_kph !== 40.0 && telem.speed_limit_kph !== 40
      ? telem.speed_limit_kph
      : 75.0;

  const primarySignalReaction = (signal_records && Array.isArray(signal_records))
    ? signal_records.find((r: any) => typeof r.reaction_time_seconds === "number" && r.reaction_time_seconds > 0)?.reaction_time_seconds
    : undefined;

  const reactionTime =
    performance?.reaction_time_seconds ??
    performance?.reaction_time_sec ??
    primarySignalReaction ??
    0;

  // Standardized Telemetry box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(15, y, pageWidth - 30, 16, 1, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Max Speed: ${telem.max_speed_kph !== undefined ? telem.max_speed_kph.toFixed(1) : "-"} km/h (Limit: ${effectiveSpeedLimit.toFixed(1)} km/h)`, 20, y + 5.5);
  doc.text(`Avg Speed: ${telem.avg_speed_kph !== undefined ? telem.avg_speed_kph.toFixed(1) : "-"} km/h`, 95, y + 5.5);
  doc.text(`Brake Apps: ${telem.brake_applications_count ?? 0}`, 145, y + 5.5);
  doc.text(`Service Brake: ${telem.service_brake_used ? "YES" : "NO"}`, 20, y + 11.5);
  doc.text(`Emergency Brake: ${telem.emergency_brake_used ? "YES" : "NO"}`, 65, y + 11.5);
  doc.text(`Horn Blow: ${telem.horn_used ? "YES" : "NO"}`, 110, y + 11.5);
  doc.text(`Harsh Brakes: ${telem.harsh_braking_events ?? 0}`, 155, y + 11.5);
  y += 22;

  // 100-Point Category Scores Breakdown
  const defaultScores: LCGateScoresBreakdown = {
    horn_score: (performance?.horn_usage === "PASS" || performance?.horn_usage === true || performance?.horn === "PASS" || performance?.horn === true || telem.horn_used === true) ? 15 : (isPass ? 15 : 0),
    signal_observation_score: (performance?.signal_observation === "PASS" || performance?.signal_observation === true) ? 15 : (isPass ? 15 : 0),
    driver_reaction_score: (performance?.driver_reaction === "PASS" || performance?.driver_reaction === true) ? 25 : (isPass ? 25 : 0),
    brake_application_score: (performance?.brake_application === "PASS" || performance?.brake_application === true || performance?.braking_control === "PASS" || performance?.braking_control === true) ? 20 : (isPass ? 20 : 0),
    speed_control_score: (performance?.speed_control === "PASS" || performance?.speed_control === true) ? 25 : (isPass ? 25 : 0),
  };

  const sb: LCGateScoresBreakdown = scores_breakdown || defaultScores;

  const scoreRows = [
    { name: "Warning Horn Sounding (W/L Rules)", status: `${sb.horn_score ?? sb.max_speed_limit_score ?? 0} / 15 pts` },
    { name: "LC Gate Signal Observation", status: `${sb.signal_observation_score ?? 0} / 15 pts` },
    { name: "Driver Hazard Reaction & Safe Stop", status: `${sb.driver_reaction_score ?? sb.red_signal_score ?? 0} / 25 pts` },
    { name: "Braking Response & Smooth Control", status: `${sb.brake_application_score ?? sb.brake_regen_score ?? 0} / 20 pts` },
    { name: "Speed Control Approaching Gate (<= 75 KPH)", status: `${sb.speed_control_score ?? sb.signal_speed_control_score ?? 0} / 25 pts` },
  ];

  renderTable(doc, "LC Gate Safety & Competency Audit Matrix", scoreRows, y, pageWidth);
  y += 50;
  renderMistakes(doc, mistakes, y, pageWidth);
}

function renderModule3Pdf(doc: jsPDF, attempt: Attempt, startY: number, pageWidth: number) {
  let y = startY;
  const { performance, telemetry, scores_breakdown, mistakes, summary } = attempt;
  const outcome = (summary?.result || attempt.assessment_result || attempt.result || "").toUpperCase();
  const isPass = summary?.is_passed !== undefined ? summary.is_passed : (outcome === "PASS" || attempt.passed === true);

  const telem = telemetry || {};

  // Standardized Telemetry box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(15, y, pageWidth - 30, 16, 1, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Max Speed: ${telem.max_speed_kph !== undefined ? telem.max_speed_kph.toFixed(1) : "-"} km/h (Limit: ${telem.speed_limit_kph ?? 75.0} km/h)`, 20, y + 5.5);
  doc.text(`Avg Speed: ${telem.avg_speed_kph !== undefined ? telem.avg_speed_kph.toFixed(1) : "-"} km/h`, 95, y + 5.5);
  doc.text(`Brake Apps: ${telem.brake_applications_count ?? 0}`, 145, y + 5.5);
  doc.text(`Service Brake: ${telem.service_brake_used ? "YES" : "NO"}`, 20, y + 11.5);
  doc.text(`Emergency Brake: ${telem.emergency_brake_used ? "YES" : "NO"}`, 65, y + 11.5);
  doc.text(`Horn Blow: ${telem.horn_used ? "YES" : "NO"}`, 110, y + 11.5);
  doc.text(`Harsh Brakes: ${telem.harsh_braking_events ?? 0}`, 155, y + 11.5);
  y += 22;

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

  const scoreRows = [
    { name: "ABS Signal Aspects Compliance", status: `${sb.signal_observation_score ?? 0} / 25 pts` },
    { name: "Speed Limit Compliance (<= 75 KPH)", status: `${sb.max_speed_limit_score ?? 0} / 10 pts` },
    { name: "Signal-Specific Speed Controls", status: `${sb.signal_speed_control_score ?? 0} / 15 pts` },
    { name: "Air Brake & Regenerative Brake Usage", status: `${sb.brake_regen_score ?? 0} / 15 pts` },
    { name: "Stopping Before RED / No SPAD", status: `${sb.red_signal_score ?? 0} / 25 pts` },
    { name: "Restricted Speed Running (<= 15 KPH)", status: `${sb.restricted_speed_score ?? 0} / 10 pts` },
  ];

  renderTable(doc, "Rear Collision Safety & Competency Audit Matrix", scoreRows, y, pageWidth);
  y += 50;
  renderMistakes(doc, mistakes, y, pageWidth);
}

function renderModule4Pdf(doc: jsPDF, attempt: Attempt, startY: number, pageWidth: number) {
  let y = startY;
  const isPass = (attempt.assessment_result || attempt.result || "").toUpperCase() === "PASS" || attempt.passed === true;
  const { performance, telemetry, scores_breakdown, summary, mistakes } = attempt;
  const safeStop = summary?.safe_stop_detected ?? isPass;
  const collision = summary?.collision_detected ?? !isPass;

  const telem = telemetry || {};
  const reactionTime = performance?.reaction_time_seconds ?? performance?.reaction_time_sec ?? 0;

  // Standardized Telemetry box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(15, y, pageWidth - 30, 16, 1, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Max Speed: ${telem.max_speed_kph !== undefined ? telem.max_speed_kph.toFixed(1) : "-"} km/h (Limit: ${telem.speed_limit_kph ?? 75.0} km/h)`, 20, y + 5.5);
  doc.text(`Avg Speed: ${telem.avg_speed_kph !== undefined ? telem.avg_speed_kph.toFixed(1) : "-"} km/h`, 95, y + 5.5);
  doc.text(`Reaction: ${reactionTime > 0 ? `${reactionTime.toFixed(2)}s (<=15s)` : "No reaction"}`, 145, y + 5.5);
  doc.text(`Service Brake: ${telem.service_brake_used ? "YES" : "NO"}`, 20, y + 11.5);
  doc.text(`Emergency Brake: ${telem.emergency_brake_used ? "YES" : "NO"}`, 65, y + 11.5);
  doc.text(`Warning Horn: ${telem.horn_used ? "YES" : "NO"}`, 110, y + 11.5);
  doc.text(`Harsh Brakes: ${telem.harsh_braking_events ?? 0}`, 155, y + 11.5);
  y += 22;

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

  const scoreRows = [
    { name: "Firecracker 1 Reaction (<= 15s)", status: `${sb.firecracker_reaction_score ?? 0} / 15 pts` },
    { name: "Immediate Brake & Speed Reduction", status: `${sb.brake_speed_reduction_score ?? 0} / 15 pts` },
    { name: "Continuous Warning Horn Blow", status: `${sb.horn_score ?? 0} / 10 pts` },
    { name: "Speed Limit Compliance (<= 75 KPH)", status: `${sb.max_speed_limit_score ?? sb.speed_control_score ?? 0} / 10 pts` },
    { name: "Service Brake Handling / No Emergency", status: `${sb.train_control_score ?? 0} / 10 pts` },
    { name: "Safe Stop in Zone / No Collision", status: `${sb.collision_safe_stop_score ?? sb.collision_score ?? 0} / 40 pts` },
  ];

  renderTable(doc, "Derailment Hazard Safety Audit Matrix", scoreRows, y, pageWidth);
  y += 50;
  renderMistakes(doc, mistakes, y, pageWidth);
}

function renderModule5Pdf(doc: jsPDF, attempt: Attempt, startY: number, pageWidth: number) {
  let y = startY;
  const { performance, telemetry, scores_breakdown, mistakes, summary } = attempt;
  const outcome = (summary?.result || attempt.assessment_result || attempt.result || "").toUpperCase();
  const isPass = summary?.is_passed !== undefined ? summary.is_passed : (outcome === "PASS" || attempt.passed === true);

  const telem = telemetry || {};

  // Standardized Telemetry box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(15, y, pageWidth - 30, 16, 1, 1, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Max Speed: ${telem.max_speed_kph !== undefined ? telem.max_speed_kph.toFixed(1) : "-"} km/h (Limit: ${telem.speed_limit_kph ?? 75.0} km/h)`, 20, y + 5.5);
  doc.text(`Avg Speed: ${telem.avg_speed_kph !== undefined ? telem.avg_speed_kph.toFixed(1) : "-"} km/h`, 95, y + 5.5);
  doc.text(`Brake Apps: ${telem.brake_applications_count ?? 0}`, 145, y + 5.5);
  doc.text(`Service Brake: ${telem.service_brake_used ? "YES" : "NO"}`, 20, y + 11.5);
  doc.text(`Emergency Brake: ${telem.emergency_brake_used ? "YES" : "NO"}`, 65, y + 11.5);
  doc.text(`Warning Horn: ${telem.horn_used ? "YES" : "NO"}`, 110, y + 11.5);
  doc.text(`Harsh Decels: ${telem.harsh_braking_events ?? 0}`, 155, y + 11.5);
  y += 22;

  // 100-Point Category Scores Breakdown
  const defaultScores: ModifiedSemiAutoScoresBreakdown = {
    max_speed_limit_score: (performance?.max_speed_limit === "PASS" || performance?.max_speed_limit === true || performance?.signal_observation === "PASS" || performance?.signal_observation === true) ? 5 : (isPass ? 5 : 0),
    double_yellow_speed_score: (performance?.speed_control === "PASS" || performance?.speed_control === true) ? 12 : (isPass ? 12 : 0),
    signal_speed_control_score: (performance?.speed_control === "PASS" || performance?.speed_control === true) ? 13 : (isPass ? 13 : 0),
    red_signal_score: (performance?.red_signal_response === "PASS" || performance?.red_signal_response === true) ? 18 : (isPass ? 18 : 0),
    restricted_speed_score: (performance?.restricted_speed_control === "PASS" || performance?.restricted_speed_control === true) ? 8 : (isPass ? 8 : 0),
    brake_regen_score: (performance?.brake_regen_response === "PASS" || performance?.brake_regen_response === true) ? 44 : (isPass ? 44 : 0),
  };

  const sb: ModifiedSemiAutoScoresBreakdown = scores_breakdown || defaultScores;

  const scoreRows = [
    { name: "Starter Signal Departure & Speed Limit", status: `${sb.max_speed_limit_score ?? sb.signal_observation_score ?? 0} / 5 pts` },
    { name: "Double Yellow Speed Control (<= 60 km/h)", status: `${sb.double_yellow_speed_score ?? 0} / 12 pts` },
    { name: "Yellow Signal Speed Control (<= 30 km/h)", status: `${sb.signal_speed_control_score ?? 0} / 13 pts` },
    { name: "Red 806 Stop & 20s Wait", status: `${sb.red_signal_score ?? 0} / 18 pts` },
    { name: "Restricted Speed Section (<= 10 km/h)", status: `${sb.restricted_speed_score ?? 0} / 8 pts` },
    { name: "Safe Stop Before Standing Train", status: `${sb.brake_regen_score ?? 0} / 44 pts` },
  ];

  renderTable(doc, "Modified Semi-Auto Safety & Procedure Audit Matrix", scoreRows, y, pageWidth);
  y += 50;
  renderMistakes(doc, mistakes, y, pageWidth);
}

function ensurePdfSpace(
  doc: jsPDF,
  currentY: number,
  neededHeight: number,
  pageHeight: number,
): number {
  if (currentY + neededHeight > pageHeight - 18) {
    doc.addPage();
    return 20;
  }
  return currentY;
}

function renderObjectVisitsPdf(
  doc: jsPDF,
  attempt: Attempt,
  startY: number,
  pageWidth: number,
  pageHeight: number,
): number {
  const entries = getDisplayObjectVisits(attempt);
  if (entries.length === 0) return startY;

  let y = ensurePdfSpace(doc, startY, 22, pageHeight);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  doc.text("Module Object Exploration & Time Tracking", 15, y);
  y += 5;

  let anyFallback = false;

  const drawSubmoduleTableHeader = (curY: number): number => {
    doc.setFillColor(236, 253, 245);
    doc.rect(15, curY, pageWidth - 30, 6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(36, 102, 72);
    doc.text("#", 18, curY + 4.2);
    doc.text("Equipment name", 28, curY + 4.2);
    doc.text("Object ID", 122, curY + 4.2);
    return curY + 6;
  };

  for (const entry of entries) {
    y = ensurePdfSpace(doc, y, 22, pageHeight);

    const hasProgress = entry.percentage !== null;
    const headerHeight = hasProgress ? 10.5 : 7;

    // Submodule header bar
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(15, y, pageWidth - 30, headerHeight, 1, 1, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(entry.display_title, 18, y + 4.8);

    const visitedSummary = `${formatPdfVisitedSummary(entry)}${
      entry.is_expected_total ? " (expected)" : ""
    }`;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.3);
    if (entry.exceeds_expected_total) {
      doc.setTextColor(180, 83, 9);
    } else {
      doc.setTextColor(36, 102, 72);
    }
    doc.text(
      `${visitedSummary}   |   ${formatTimeSpentLabel(entry.total_duration_seconds)}`,
      pageWidth - 18,
      y + 4.8,
      { align: "right" },
    );

    if (hasProgress && entry.percentage !== null) {
      const barX = 18;
      const barY = y + 7.2;
      const barW = pageWidth - 36;
      const fillW = Math.max(0, Math.min(barW, (barW * entry.percentage) / 100));
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(barX, barY, barW, 1.6, 0.8, 0.8, "F");
      if (fillW > 0) {
        if (entry.exceeds_expected_total) {
          doc.setFillColor(217, 119, 6);
        } else {
          doc.setFillColor(46, 125, 91);
        }
        doc.roundedRect(barX, barY, fillW, 1.6, 0.8, 0.8, "F");
      }
    }

    y += headerHeight + 1;

    const items =
      entry.visited_objects && entry.visited_objects.length > 0
        ? entry.visited_objects
        : entry.visited_object_ids.map((id) => ({
            object_id: id,
            equipment_name: null,
            display_name: id,
            submodule_id: entry.submodule_id ?? null,
            visited_at: "",
          }));

    if (items.length === 0) {
      y = ensurePdfSpace(doc, y, 8, pageHeight);
      doc.setFillColor(248, 250, 249);
      doc.roundedRect(15, y, pageWidth - 30, 7, 1, 1, "F");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(100, 116, 139);
      doc.text("No objects recorded for this submodule.", 20, y + 4.8);
      y += 10;
      continue;
    }

    y = drawSubmoduleTableHeader(y);

    items.forEach((item, idx) => {
      const { label, isFallback } = resolveVisitedObjectLabel(item);
      if (isFallback) anyFallback = true;

      doc.setFont("helvetica", isFallback ? "italic" : "normal");
      doc.setFontSize(8);
      const nameLines = doc.splitTextToSize(label, 90);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      const idLines = doc.splitTextToSize(
        item.object_id || "-",
        pageWidth - 15 - 124,
      );

      const lineCount = Math.max(nameLines.length, idLines.length, 1);
      const rowHeight = Math.max(6, lineCount * 3.8 + 2.2);

      if (y + rowHeight > pageHeight - 18) {
        doc.addPage();
        y = 20;
        y = drawSubmoduleTableHeader(y);
      }

      if (idx % 2 === 0) {
        doc.setFillColor(248, 250, 249);
        doc.rect(15, y, pageWidth - 30, rowHeight, "F");
      }

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(71, 85, 105);
      doc.text(String(idx + 1), 18, y + 4.2);

      doc.setFont("helvetica", isFallback ? "italic" : "normal");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(nameLines, 28, y + 4.2);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(idLines, 122, y + 4.2);

      y += rowHeight;
    });

    y += 4;
  }

  if (anyFallback) {
    y = ensurePdfSpace(doc, y, 8, pageHeight);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "Some names are auto-generated from object IDs; catalog not yet synced.",
      15,
      y + 2,
    );
    y += 7;
  }

  return y + 3;
}

function renderGenericPdf(
  doc: jsPDF,
  attempt: Attempt,
  startY: number,
  pageWidth: number,
  pageHeight: number,
) {
  const nextY = renderObjectVisitsPdf(doc, attempt, startY, pageWidth, pageHeight);
  renderMistakes(doc, attempt.mistakes, nextY, pageWidth, pageHeight);
}

function renderTable(doc: jsPDF, title: string, rows: { name: string; status: string }[], startY: number, pageWidth: number) {
  let y = startY;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  doc.text(title, 15, y);

  y += 4;
  doc.setFillColor(236, 253, 245);
  doc.rect(15, y, pageWidth - 30, 6, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(36, 102, 72);
  doc.text("Evaluation Parameter / Stage", 20, y + 4.2);
  doc.text("Result / Score", pageWidth - 55, y + 4.2);

  y += 6;
  rows.forEach((r, idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 249);
      doc.rect(15, y, pageWidth - 30, 6, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(r.name, 20, y + 4.2);

    const isGood = r.status === "PASS" || r.status === "SAFE STOP" || r.status.includes("pts");
    doc.setFont("helvetica", "bold");
    doc.setTextColor(isGood ? 46 : 220, isGood ? 125 : 38, isGood ? 91 : 38);
    doc.text(r.status, pageWidth - 55, y + 4.2);

    y += 6;
  });
}

function renderMistakes(
  doc: jsPDF,
  mistakes: (Mistake | string)[] | undefined,
  startY: number,
  pageWidth: number,
  pageHeight = 297,
) {
  let y = ensurePdfSpace(doc, startY, 18, pageHeight);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  doc.text("Recorded Mistakes & Infractions", 15, y);

  y += 4;
  const list = mistakes || [];
  if (list.length === 0) {
    doc.setFillColor(248, 250, 249);
    doc.roundedRect(15, y, pageWidth - 30, 8, 1, 1, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(46, 125, 91);
    doc.text("No infractions or penalties recorded.", 20, y + 5.5);
    return;
  }

  const drawMistakeHeader = (curY: number): number => {
    doc.setFillColor(241, 245, 249);
    doc.rect(15, curY, pageWidth - 30, 6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text("Description", 20, curY + 4.2);
    doc.text("Penalty", pageWidth - 35, curY + 4.2);
    return curY + 6;
  };

  y = drawMistakeHeader(y);

  list.forEach((m, idx) => {
    const text = typeof m === "string" ? m : m.description || m.type || "Infraction";
    const penalty = typeof m === "string" ? undefined : m.penalty;
    const descLines = doc.splitTextToSize(text, pageWidth - 72);
    const rowHeight = Math.max(6, descLines.length * 3.8 + 2.2);

    if (y + rowHeight > pageHeight - 18) {
      doc.addPage();
      y = 20;
      y = drawMistakeHeader(y);
    }

    if (idx % 2 === 0) {
      doc.setFillColor(254, 242, 242);
      doc.rect(15, y, pageWidth - 30, rowHeight, "F");
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(descLines, 20, y + 4.2);

    doc.setFont("helvetica", "bold");
    doc.setTextColor(220, 38, 38);
    doc.text(penalty !== undefined && penalty > 0 ? `-${Math.abs(penalty)} pts` : "Recorded", pageWidth - 35, y + 4.2);
    y += rowHeight;
  });
}
