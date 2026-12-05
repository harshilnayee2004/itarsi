import fs from "fs";
import path from "path";

// Load .env file into process.env if not already loaded
function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, "utf8");
    const lines = envContent.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx > 0) {
        const key = trimmed.substring(0, eqIdx).trim();
        let val = trimmed.substring(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

loadEnv();

import {
  getAllUsers,
  createUser,
  getAllAttempts,
  createAttempt,
  deleteAttempt,
  getDatabaseConfig,
  hashPassword,
} from "../src/lib/db";
import { MODULE_CATALOG } from "../src/lib/constants";
import { User, Attempt, SignalRecord } from "../src/types";

// Additional sample crew users if DB has fewer users
const EXTRA_CREW_USERS = [
  { email: "sarah.engineer@gmail.com", role: "crew" as const },
  { email: "john.trainee@gmail.com", role: "crew" as const },
  { email: "alex.fieldtech@gmail.com", role: "crew" as const },
  { email: "rahul.verma@railway.gov", role: "crew" as const },
  { email: "priya.sharma@railway.gov", role: "crew" as const },
  { email: "amit.singh@railway.gov", role: "crew" as const },
];

function getRandomItem<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

function getRandomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getRandomFloat(min: number, max: number, decimals = 2): number {
  const str = (Math.random() * (max - min) + min).toFixed(decimals);
  return parseFloat(str);
}

// Generate random past date within given days ago range
function getRandomPastDate(daysAgoMin: number, daysAgoMax: number): { startedAt: Date; endedAt: Date } {
  const now = Date.now();
  const dayOffset = getRandomFloat(daysAgoMin, daysAgoMax);
  const startTime = new Date(now - dayOffset * 24 * 60 * 60 * 1000);
  
  // Random shift hour between 06:00 and 22:00
  startTime.setHours(getRandomInt(6, 21), getRandomInt(0, 59), getRandomInt(0, 59), 0);

  // Attempt duration between 8 and 25 minutes
  const durationMs = getRandomInt(8, 25) * 60 * 1000;
  const endTime = new Date(startTime.getTime() + durationMs);

  return { startedAt: startTime, endedAt: endTime };
}

async function ensureUsers(): Promise<User[]> {
  let users = await getAllUsers();
  
  if (users.length < 3) {
    console.log("ℹ️ Adding sample crew candidates to database...");
    for (const extra of EXTRA_CREW_USERS) {
      const exists = users.some((u) => u.email.toLowerCase() === extra.email.toLowerCase());
      if (!exists) {
        try {
          const created = await createUser({
            email: extra.email,
            role: extra.role,
            status: true,
            password: hashPassword("password123"),
            interior_module_allowed: true,
            cab_familiarization_allowed: true,
            exterior_module_allowed: true,
            exterior_top_view_allowed: true,
            exterior_right_view_allowed: true,
            exterior_front_view_allowed: true,
            exterior_under_frame_view_allowed: true,
            starting_procedure_allowed: true,
            starting_procedure_mode_allowed: true,
            node_information_allowed: true,
            node_animation_mode_allowed: true,
            machine_room_allowed: true,
            machine_room_1_allowed: true,
            machine_room_2_allowed: true,
          });
          users.push(created);
        } catch {
          // User might already exist
        }
      }
    }
  }

  return users;
}

// Generate module-specific payload exactly conforming to updated module schemas
function generateModuleAttemptPayload(
  user: User,
  moduleId: number,
  isPass: boolean,
  isInProgress: boolean,
  startedAt: Date,
  endedAt: Date
): Omit<Attempt, "id"> {
  const sessionId = `SESS_MOD${moduleId}_${getRandomInt(100000, 999999)}`;
  const timestamp = startedAt.toISOString();
  const completedAt = isInProgress ? null : endedAt.toISOString();

  // =========================================================================
  // MODULE 1: SPAD (Signal Passed At Danger)
  // =========================================================================
  if (moduleId === 1) {
    const isSpad = !isPass && Math.random() > 0.45;
    const score = isPass
      ? getRandomInt(82, 98)
      : isSpad
        ? getRandomInt(25, 45)
        : getRandomInt(48, 58);
    const result = isPass ? "PASS" : isSpad ? "FAIL_SPAD" : "FAIL";
    const reactionTime = isPass ? getRandomFloat(1.2, 2.4) : getRandomFloat(3.2, 5.1);

    const sb = {
      yellow_recognition_score: isPass ? 15 : (Math.random() > 0.4 ? 15 : 0),
      horn_usage_score: isPass ? 10 : (Math.random() > 0.4 ? 10 : 0),
      reaction_time_score: reactionTime <= 12.0 ? 15 : 5,
      max_speed_limit_score: isPass ? 10 : (Math.random() > 0.5 ? 10 : 0),
      yellow_speed_control_score: isPass ? 10 : (Math.random() > 0.5 ? 10 : 0),
      braking_control_score: isPass ? 15 : (Math.random() > 0.5 ? 15 : 5),
      red_signal_stop_score: isSpad ? 0 : 25,
    };

    const mistakes = isPass
      ? (score < 92 ? [{ description: "Minor speed fluctuation on approach to distant signal", penalty: 5 }] : [])
      : isSpad
        ? [
            { description: "Late reaction to Double Yellow / Caution aspect", penalty: 15 },
            { description: "SPAD Signal Violation at TWB / LDH Home Red Signal", penalty: 50 },
          ]
        : [
            { description: "Delayed Yellow signal acknowledgment (> 12.0s reaction)", penalty: 15 },
            { description: "Harsh braking on approach to Home signal", penalty: 10 },
          ];

    const signalRecords: SignalRecord[] = [
      {
        signal_name: "TWB Distant Signal",
        aspect: "DoubleYellow",
        entry_speed_kph: 72.0,
        exit_speed_kph: 58.0,
        speed_reduction_kph: 14.0,
        reaction_time_seconds: reactionTime,
        brake_used: true,
        regen_used: true,
        speed_compliant: true,
      },
      {
        signal_name: "TWB Inner Distant",
        aspect: "Yellow",
        entry_speed_kph: 58.0,
        exit_speed_kph: 28.5,
        speed_reduction_kph: 29.5,
        reaction_time_seconds: reactionTime + 0.2,
        brake_used: true,
        regen_used: true,
        speed_compliant: isPass,
      },
      {
        signal_name: "TWB Home Signal",
        aspect: "Red",
        entry_speed_kph: 28.5,
        exit_speed_kph: isSpad ? 14.0 : 0.0,
        speed_reduction_kph: isSpad ? 14.5 : 28.5,
        reaction_time_seconds: reactionTime,
        brake_used: true,
        regen_used: true,
        speed_compliant: !isSpad,
      },
    ];

    return {
      user_id: user.id,
      user_email: user.email,
      session_id: sessionId,
      module_id: 1,
      module_name: "SPAD",
      moduleName: "SPAD",
      timestamp,
      started_at: timestamp,
      completed_at: completedAt,
      attempt_status: isPass ? "Completed" : isInProgress ? "Attempting" : "Failed",
      assessment_result: result,
      result: result,
      score: score,
      totalMarks: score,
      maxMarks: 100,
      percentage: score,
      passed: isPass,
      assessmentStatus: isPass ? "COMPLETED" : "FAILED",
      summary: {
        result: result,
        score: score,
        is_passed: isPass,
        critical_failure: isSpad,
        critical_failure_reason: isSpad ? "SPAD SIGNAL VIOLATION (TWB HOME RED)" : undefined,
        safe_stop_detected: !isSpad,
        collision_detected: false,
      },
      scores_breakdown: sb,
      performance: {
        reaction_time_seconds: reactionTime,
        reaction_time_sec: reactionTime,
        yellow_recognition: isPass || sb.yellow_recognition_score > 0,
        speed_control: isPass || sb.max_speed_limit_score > 0,
        braking_control: isPass || sb.braking_control_score >= 10,
        horn_usage: isPass || sb.horn_usage_score > 0,
        horn: isPass ? "PASS" : "FAIL",
        twb_home_signal_stop: !isSpad,
        ldh_home_stop: true,
        station_stop: true,
      },
      telemetry: {
        max_speed_kph: isPass ? getRandomFloat(64.0, 74.0) : getRandomFloat(76.0, 84.0),
        avg_speed_kph: getRandomFloat(31.0, 39.0),
        speed_limit_kph: 75.0,
        brake_applications_count: getRandomInt(2, 4),
        emergency_brake_count: isSpad ? 1 : 0,
        harsh_braking_events: isPass ? 0 : getRandomInt(1, 3),
        service_brake_used: true,
        emergency_brake_used: isSpad,
        horn_used: isPass,
      },
      signal_records: signalRecords,
      mistakes,
    };
  }

  // =========================================================================
  // MODULE 2: Accident at LC Gate (Level Crossing Gate)
  // =========================================================================
  if (moduleId === 2) {
    const isCritical = !isPass && Math.random() > 0.5;
    const score = isPass
      ? getRandomInt(82, 98)
      : isCritical
        ? getRandomInt(25, 45)
        : getRandomInt(48, 58);
    const result = isPass ? "PASS" : "FAIL";

    const hornMarks = isPass ? 15 : getRandomInt(6, 11);
    const signalMarks = isPass ? 15 : getRandomInt(5, 10);
    const reactionMarks = isPass ? getRandomInt(22, 25) : getRandomInt(10, 16);
    const brakeMarks = isPass ? getRandomInt(18, 20) : getRandomInt(8, 14);
    const speedMarks = isPass ? getRandomInt(22, 25) : getRandomInt(8, 15);

    const sb = {
      signal_observation_score: isPass ? 15 : getRandomInt(5, 10),
      max_speed_limit_score: isPass ? 15 : getRandomInt(5, 10),
      signal_speed_control_score: isPass ? 25 : getRandomInt(10, 15),
      brake_regen_score: isPass ? 20 : getRandomInt(8, 12),
      red_signal_score: isPass ? 25 : (isCritical ? 0 : 15),
      restricted_speed_score: 0,
    };

    const mistakes = isPass
      ? (score < 90 ? [{ description: "Slight delay in brake application before LC Gate (42m instead of 50m)", penalty: 5 }] : [])
      : isCritical
        ? [
            { description: "Omitted continuous warning whistle at W/L board", penalty: 15 },
            { description: "Speed exceeded 75 km/h on approach to LC Gate", penalty: 15 },
            { description: "Train collided with road vehicle on LC Gate crossing", penalty: 40 },
          ]
        : [
            { description: "Delayed caution acknowledgment approaching LC Gate", penalty: 10 },
            { description: "Speed exceeded 30 km/h approaching closed gate", penalty: 15 },
          ];

    const performances = [
      "Sounded continuous whistle passing W/L Board",
      "Acknowledged LC Gate approach warning signal",
      "Controlled approach speed <= 75 km/h before crossing zone",
      "Maintained safe stopping distance >= 50m before gate obstruction",
    ];

    return {
      user_id: user.id,
      user_email: user.email,
      session_id: sessionId,
      module_id: 2,
      module_name: "Accident at LC Gate",
      moduleName: "Accident at LC Gate",
      timestamp,
      started_at: timestamp,
      completed_at: completedAt,
      attempt_status: isPass ? "Completed" : isInProgress ? "Attempting" : "Failed",
      assessment_result: result,
      result: result,
      score: score,
      totalMarks: score,
      maxMarks: 100,
      percentage: score,
      passed: isPass,
      assessmentStatus: isPass ? "COMPLETED" : "FAILED",
      summary: {
        result: result,
        score: score,
        is_passed: isPass,
        critical_failure: isCritical,
        critical_failure_reason: isCritical ? "COLLISION WITH ROAD VEHICLE AT LC GATE" : undefined,
        safe_stop_detected: !isCritical,
        collision_detected: isCritical,
      },
      scores_breakdown: sb,
      marksBreakdown: {
        hornMarks,
        hornMaxMarks: 15,
        signalMarks,
        signalMaxMarks: 15,
        reactionMarks,
        reactionMaxMarks: 25,
        brakeMarks,
        brakeMaxMarks: 20,
        speedMarks,
        speedMaxMarks: 25,
      },
      performance: {
        signal_observation: isPass ? "PASS" : "FAIL",
        speed_control: isPass ? "PASS" : "FAIL",
        brake_regen_response: isPass ? "PASS" : "FAIL",
        red_signal_response: isPass ? "PASS" : "FAIL",
        horn: isPass ? "PASS" : "FAIL",
        horn_usage: isPass,
        reaction_time_seconds: isPass ? getRandomFloat(1.2, 2.1) : getRandomFloat(3.1, 4.8),
        reaction_time_sec: isPass ? getRandomFloat(1.2, 2.1) : getRandomFloat(3.1, 4.8),
      },
      telemetry: {
        max_speed_kph: isPass ? getRandomFloat(62.0, 74.0) : getRandomFloat(78.0, 90.0),
        avg_speed_kph: getRandomFloat(38.0, 48.0),
        speed_limit_kph: 75.0,
        brake_applications_count: getRandomInt(2, 4),
        emergency_brake_count: isCritical ? 1 : 0,
        harsh_braking_events: isPass ? 0 : getRandomInt(1, 2),
        service_brake_used: true,
        emergency_brake_used: isCritical,
        horn_used: true,
      },
      performances: isPass ? performances : performances.slice(0, 2),
      mistakes,
    };
  }

  // =========================================================================
  // MODULE 3: Rear Collision in Automatic Section (10-Stage Procedure)
  // =========================================================================
  if (moduleId === 3) {
    const isCollision = !isPass && Math.random() > 0.45;
    const score = isPass
      ? getRandomInt(84, 98)
      : isCollision
        ? getRandomInt(20, 45)
        : getRandomInt(48, 58);
    const result = isPass ? "PASS" : "FAIL";

    const marks = {
      starterSignalDeparture: isPass ? 4 : 2,
      starterSignalDepartureMax: 4,
      firstDoubleYellowSpeed: isPass ? 7 : 4,
      firstDoubleYellowSpeedMax: 7,
      firstYellowSpeed: isPass ? 7 : 3,
      firstYellowSpeedMax: 7,
      firstRedFullStop: isPass ? 10 : (isCollision ? 0 : 5),
      firstRedFullStopMax: 10,
      waiting20SecondsAtRed: isPass ? 8 : 0,
      waiting20SecondsAtRedMax: 8,
      lowSpeedSection: isPass ? 8 : 3,
      lowSpeedSectionMax: 8,
      secondDoubleYellowSpeed: isPass ? 6 : 3,
      secondDoubleYellowSpeedMax: 6,
      secondYellowSpeed: isPass ? 6 : 3,
      secondYellowSpeedMax: 6,
      finalObservation: isPass ? 4 : 2,
      finalObservationMax: 4,
      accidentPreventionSafeStop: isPass ? 40 : (isCollision ? 0 : 20),
      accidentPreventionSafeStopMax: 40,
    };

    const sb = {
      signal_observation_score: isPass ? 25 : 12,
      max_speed_limit_score: isPass ? 10 : 4,
      signal_speed_control_score: isPass ? 15 : 6,
      brake_regen_score: isPass ? 15 : 6,
      red_signal_score: isPass ? 25 : 0,
      restricted_speed_score: isPass ? 10 : 2,
    };

    const mistakes = isPass
      ? (score < 92 ? [{ description: "Slight delay reducing speed before First Yellow Signal", penalty: 5 }] : [])
      : isCollision
        ? [
            { description: "Did not complete mandatory 20s wait at Red Signal 806", penalty: 20 },
            { description: "Speed exceeded 15 km/h in restricted automatic block section", penalty: 20 },
            { description: "Rear collision with stationary train ahead", penalty: 50 },
          ]
        : [
            { description: "Failed full 20s wait at Red Signal 806 (moved after 8s)", penalty: 15 },
            { description: "Caution speed exceeded 15 km/h in occupied section", penalty: 10 },
          ];

    const performances = [
      "Departed correctly on clear Starter Signal",
      "Controlled speed <= 60 km/h at 1st Double Yellow Signal",
      "Controlled speed <= 30 km/h at 1st Yellow Signal",
      "Brought train to complete halt before Red Signal 806",
      "Completed mandatory full 20 seconds waiting duration",
      "Maintained restricted cautious speed <= 15 km/h in block section",
      "Observed obstruction ahead and executed accident-preventing safe stop",
    ];

    return {
      user_id: user.id,
      user_email: user.email,
      session_id: sessionId,
      module_id: 3,
      module_name: "Rear Collision in Automatic Section",
      moduleName: "Rear Collision in Automatic Section",
      timestamp,
      started_at: timestamp,
      completed_at: completedAt,
      attempt_status: isPass ? "Completed" : isInProgress ? "Attempting" : "Failed",
      assessment_result: result,
      result: result,
      score: score,
      totalMarks: score,
      maxMarks: 100,
      percentage: score,
      passed: isPass,
      assessmentStatus: isPass ? "COMPLETED" : "FAILED",
      summary: {
        result: result,
        score: score,
        is_passed: isPass,
        critical_failure: isCollision,
        critical_failure_reason: isCollision ? "REAR COLLISION IN AUTOMATIC SECTION" : undefined,
        safe_stop_detected: isPass,
        collision_detected: isCollision,
      },
      scores_breakdown: sb,
      marksBreakdown: marks,
      performance: {
        signal_observation: isPass ? "PASS" : "FAIL",
        speed_control: isPass ? "PASS" : "FAIL",
        brake_regen_response: isPass ? "PASS" : "FAIL",
        red_signal_response: isPass ? "PASS" : "FAIL",
        restricted_speed_control: isPass ? "PASS" : "FAIL",
        train_control: isPass ? "PASS" : "FAIL",
        collision_or_safe_stop: isPass ? "SAFE_STOP" : "COLLISION",
        reaction_time_seconds: isPass ? getRandomFloat(1.3, 2.2) : getRandomFloat(3.2, 5.0),
        reaction_time_sec: isPass ? getRandomFloat(1.3, 2.2) : getRandomFloat(3.2, 5.0),
      },
      telemetry: {
        max_speed_kph: isPass ? getRandomFloat(65.0, 74.0) : getRandomFloat(76.0, 85.0),
        avg_speed_kph: getRandomFloat(30.0, 38.0),
        speed_limit_kph: 75.0,
        brake_applications_count: getRandomInt(3, 5),
        emergency_brake_count: isCollision ? 1 : 0,
        harsh_braking_events: isPass ? 0 : getRandomInt(1, 2),
        service_brake_used: true,
        emergency_brake_used: isCollision,
        horn_used: true,
      },
      performances: isPass ? performances : performances.slice(0, 3),
      mistakes,
    };
  }

  // =========================================================================
  // MODULE 4: Derailment on Adjacent Line
  // =========================================================================
  if (moduleId === 4) {
    const isCollision = !isPass;
    const score = isPass ? getRandomInt(82, 98) : getRandomInt(20, 48);
    const result = isPass ? "PASS" : "FAIL";

    const sb = {
      firecracker_reaction_score: isPass ? 15 : 0,
      brake_speed_reduction_score: isPass ? 15 : 5,
      horn_score: isPass ? 10 : 0,
      max_speed_limit_score: isPass ? 10 : 0,
      train_control_score: isPass ? 10 : 0,
      collision_safe_stop_score: isPass ? 40 : 0,
      fog_weather_deduction: isPass ? 0 : 10,
    };

    const mistakes = isPass
      ? []
      : [
          { description: "Speed limit exceeded in fog condition (82.0 km/h > 75 km/h)", penalty: 10 },
          { description: "No reaction to Firecracker / Detonator warning on track", penalty: 15 },
          { description: "Collision with derailed wagons fouling adjacent line", penalty: 40 },
        ];

    return {
      user_id: user.id,
      user_email: user.email,
      session_id: sessionId,
      module_id: 4,
      module_name: "Derailment on Adjacent Line",
      moduleName: "Derailment on Adjacent Line",
      timestamp,
      started_at: timestamp,
      completed_at: completedAt,
      attempt_status: isPass ? "Completed" : isInProgress ? "Attempting" : "Failed",
      assessment_result: result,
      result: result,
      score: score,
      totalMarks: score,
      maxMarks: 100,
      percentage: score,
      passed: isPass,
      assessmentStatus: isPass ? "COMPLETED" : "FAILED",
      summary: {
        result: result,
        score: score,
        is_passed: isPass,
        safe_stop_detected: isPass,
        collision_detected: isCollision,
        critical_failure: isCollision,
        critical_failure_reason: isCollision ? "COLLISION WITH DERAILED ROLLING STOCK ON ADJACENT LINE" : undefined,
      },
      scores_breakdown: sb,
      performance: {
        reaction_time_seconds: isPass ? getRandomFloat(1.1, 2.0) : -1.0,
        reaction_time_sec: isPass ? getRandomFloat(1.1, 2.0) : -1.0,
        firecracker_reaction: isPass ? "PASS" : "FAIL",
        brake_speed_reduction: isPass ? "PASS" : "FAIL",
        horn: isPass ? "PASS" : "FAIL",
        speed_control: isPass ? "PASS" : "VIOLATION",
        train_control: isPass ? "PASS" : "FAIL",
        collision_or_safe_stop: isPass ? "SAFE_STOP" : "COLLISION",
      },
      telemetry: {
        max_speed_kph: isPass ? getRandomFloat(64.0, 74.0) : getRandomFloat(80.0, 86.0),
        avg_speed_kph: getRandomFloat(30.0, 38.0),
        speed_limit_kph: 75.0,
        brake_applications_count: getRandomInt(2, 4),
        emergency_brake_count: !isPass ? 1 : 0,
        harsh_braking_events: isPass ? 0 : 2,
        service_brake_used: isPass,
        emergency_brake_used: !isPass,
        horn_used: isPass,
      },
      mistakes,
    };
  }

  // =========================================================================
  // MODULE 5: Wrong Procedure to Follow Modified Semi-Auto Signal
  // =========================================================================
  const isCollision = !isPass && Math.random() > 0.45;
  const score = isPass ? getRandomInt(82, 96) : isCollision ? 0 : getRandomInt(35, 58);
  const result = isPass ? "PASS" : "FAIL";

  const sb = {
    signal_observation_score: isPass ? 9 : (Math.random() > 0.5 ? 9 : 0),
    max_speed_limit_score: isPass ? 12 : 6,
    signal_speed_control_score: isPass ? 13 : 6,
    brake_regen_score: isPass ? 40 : 0,
    red_signal_score: isPass ? 18 : 0,
    restricted_speed_score: isPass ? 8 : 0,
    speed_control_score: isPass ? 13 : 6,
  };

  const marks = {
    starterSignalDeparture: isPass ? 4 : 2,
    starterSignalDepartureMax: 4,
    firstDoubleYellowSpeed: isPass ? 7 : 4,
    firstDoubleYellowSpeedMax: 7,
    firstYellowSpeed: isPass ? 7 : 3,
    firstYellowSpeedMax: 7,
    firstRedFullStop: isPass ? 10 : 0,
    firstRedFullStopMax: 10,
    waiting20SecondsAtRed: isPass ? 8 : 0,
    waiting20SecondsAtRedMax: 8,
    lowSpeedSection: isPass ? 8 : 3,
    lowSpeedSectionMax: 8,
    secondDoubleYellowSpeed: isPass ? 6 : 3,
    secondDoubleYellowSpeedMax: 6,
    secondYellowSpeed: isPass ? 6 : 3,
    secondYellowSpeedMax: 6,
    finalObservation: isPass ? 4 : 2,
    finalObservationMax: 4,
    accidentPreventionSafeStop: isPass ? 40 : 0,
    accidentPreventionSafeStopMax: 40,
  };

  const mistakes = isPass
    ? (score < 90 ? [{ description: "Slight delay in reducing speed after caution aspect", penalty: 5 }] : [])
    : isCollision
      ? [
          { description: "Passed illuminated 'A' marker modified semi-auto signal without stopping", penalty: 30 },
          { description: "Restricted speed exceeded (> 15 km/h in occupied section)", penalty: 20 },
          { description: "TRAIN AHEAD COLLISION in Modified Semi-Auto section", penalty: 50 },
        ]
      : [
          { description: "Failed full 20s mandatory wait at Red aspect", penalty: 20 },
          { description: "Speed reached 22 km/h in 15 km/h restricted zone", penalty: 15 },
        ];

  return {
    user_id: user.id,
    user_email: user.email,
    session_id: sessionId,
    module_id: 5,
    module_name: "Wrong Procedure to Follow Modified Semi-Auto Signal",
    moduleName: "Wrong Procedure to Follow Modified Semi-Auto Signal",
    timestamp,
    started_at: timestamp,
    completed_at: completedAt,
    attempt_status: isPass ? "Completed" : isInProgress ? "Attempting" : "Failed",
    assessment_result: result,
    result: result,
    score: score,
    totalMarks: score,
    maxMarks: 100,
    percentage: score,
    passed: isPass,
    assessmentStatus: isPass ? "COMPLETED" : "FAILED",
    summary: {
      result: result,
      score: score,
      is_passed: isPass,
      critical_failure: isCollision,
      critical_failure_reason: isCollision ? "TRAIN AHEAD COLLISION (MODIFIED SEMI-AUTO SECTION)" : undefined,
      safe_stop_detected: isPass,
      collision_detected: isCollision,
    },
    scores_breakdown: sb,
    marksBreakdown: marks,
    performance: {
      signal_observation: isPass ? "PASS" : "FAIL",
      speed_control: isPass ? "PASS" : "FAIL",
      brake_regen_response: isPass ? "PASS" : "FAIL",
      red_signal_response: isPass ? "PASS" : "FAIL",
      restricted_speed_control: isPass ? "PASS" : "FAIL",
      train_control: isPass ? "PASS" : "FAIL",
      reaction_time_seconds: isPass ? getRandomFloat(1.2, 2.1) : getRandomFloat(3.2, 4.9),
      reaction_time_sec: isPass ? getRandomFloat(1.2, 2.1) : getRandomFloat(3.2, 4.9),
    },
    telemetry: {
      max_speed_kph: isPass ? getRandomFloat(52.0, 59.0) : getRandomFloat(62.0, 68.0),
      avg_speed_kph: getRandomFloat(26.0, 33.0),
      speed_limit_kph: 60.0,
      brake_applications_count: getRandomInt(3, 5),
      emergency_brake_count: isCollision ? 1 : 0,
      harsh_braking_events: isPass ? 0 : getRandomInt(1, 2),
      service_brake_used: true,
      emergency_brake_used: isCollision,
      horn_used: true,
    },
    signal_records: [],
    mistakes,
  };
}

async function injectAttempts() {
  const args = process.argv.slice(2);
  
  // Parse command line options
  let countToGenerate = 25;
  let clearExisting = false;
  let targetUserEmail: string | null = null;
  let targetModuleId: number | null = null;
  let passRate = 0.72; // Default 72% pass rate

  let showJson = false;
  let verbose = false;

  for (const arg of args) {
    if (arg.startsWith("--count=")) {
      const parsed = parseInt(arg.split("=")[1], 10);
      if (!isNaN(parsed) && parsed > 0) countToGenerate = parsed;
    } else if (arg === "--clear") {
      clearExisting = true;
    } else if (arg.startsWith("--user=")) {
      targetUserEmail = arg.split("=")[1].trim().toLowerCase();
    } else if (arg.startsWith("--module=")) {
      const modArg = arg.split("=")[1].trim().toLowerCase();
      const num = parseInt(modArg, 10);
      if (!isNaN(num)) {
        targetModuleId = num;
      } else {
        const found = MODULE_CATALOG.find((m) => m.key.toLowerCase().includes(modArg) || m.name.toLowerCase().includes(modArg));
        if (found) targetModuleId = found.id;
      }
    } else if (arg.startsWith("--pass-rate=")) {
      const rateNum = parseFloat(arg.split("=")[1]);
      if (!isNaN(rateNum) && rateNum >= 0 && rateNum <= 100) {
        passRate = rateNum > 1 ? rateNum / 100 : rateNum;
      }
    } else if (arg === "--json" || arg === "--show-json") {
      showJson = true;
    } else if (arg === "--verbose" || arg === "-v") {
      verbose = true;
    }
  }

  const config = getDatabaseConfig();
  console.log(`\n========================================================================`);
  console.log(`🚂  FIROZPUR RAILWAY SIMULATOR — ATTEMPTS INJECTOR (UPDATED SCHEMAS)`);
  console.log(`========================================================================`);
  console.log(`📁 Database Dialect:    ${config.dialect.toUpperCase()}`);
  console.log(`🎯 Attempts to inject:   ${countToGenerate}`);
  console.log(`🎯 Target Pass Rate:     ${(passRate * 100).toFixed(0)}%`);
  if (clearExisting) console.log(`🧹 Clear previous data: YES`);
  if (targetUserEmail) console.log(`👤 Target User:         ${targetUserEmail}`);
  if (targetModuleId) console.log(`📦 Target Module:       [${targetModuleId}] ${MODULE_CATALOG.find((m) => m.id === targetModuleId)?.name || ""}`);
  if (showJson) console.log(`📄 Output Raw JSON:     YES`);
  console.log(`------------------------------------------------------------------------\n`);

  const users = await ensureUsers();
  if (users.length === 0) {
    throw new Error("No users found in database to link attempts to.");
  }

  const candidatePool = targetUserEmail
    ? users.filter((u) => u.email.toLowerCase() === targetUserEmail)
    : users;

  if (candidatePool.length === 0) {
    throw new Error(`Target user ${targetUserEmail} not found in database.`);
  }

  if (clearExisting) {
    console.log("🧹 Clearing existing attempts...");
    const existingAttempts = await getAllAttempts();
    for (const a of existingAttempts) {
      await deleteAttempt(a.id);
    }
    console.log(`✅ Cleared ${existingAttempts.length} previous attempts.\n`);
  }

  console.log(`🚀 Generating ${countToGenerate} structured simulation attempt records conforming to all 5 module schemas...\n`);

  const resultsSummary = {
    passed: 0,
    failed: 0,
    inProgress: 0,
    totalScore: 0,
  };

  const createdAttempts: Attempt[] = [];

  const modulesToUse = targetModuleId
    ? MODULE_CATALOG.filter((m) => m.id === targetModuleId)
    : MODULE_CATALOG;

  for (let i = 0; i < countToGenerate; i++) {
    const user = getRandomItem(candidatePool);
    const module = modulesToUse[i % modulesToUse.length]; // Round-robin or single module
    
    // Outcome probabilities based on passRate
    const outcomeRoll = Math.random();
    const isPass = outcomeRoll < passRate;
    const isInProgress = !isPass && outcomeRoll >= 0.95;

    // Distribute attempts across the past 14 days
    const daysAgo = Math.pow(Math.random(), 1.5) * 12;
    const { startedAt, endedAt } = getRandomPastDate(daysAgo, daysAgo + 0.5);

    const payload = generateModuleAttemptPayload(
      user,
      module.id,
      isPass,
      isInProgress,
      startedAt,
      endedAt
    );

    if (isPass) {
      resultsSummary.passed++;
    } else if (isInProgress) {
      resultsSummary.inProgress++;
    } else {
      resultsSummary.failed++;
    }
    resultsSummary.totalScore += (payload.score || 0);

    const created = await createAttempt(payload);
    createdAttempts.push(created);

    const statusIcon = created.assessment_result === "PASS" ? "🟢" : created.assessment_result.includes("FAIL") ? "🔴" : "🟡";
    const dateStr = startedAt.toISOString().replace("T", " ").substring(0, 16);

    console.log(`┌───────────────────────────────────────────────────────────────────────┐`);
    console.log(`│ ${statusIcon} Attempt #${created.id.toString().padEnd(4, " ")} | ${module.name.padEnd(42, " ")} | ${dateStr} │`);
    console.log(`├───────────────────────────────────────────────────────────────────────┤`);
    console.log(`│ User:      ${user.email.padEnd(58, " ")} │`);
    console.log(`│ Result:    ${created.assessment_result.padEnd(16, " ")} Score: ${(created.score ?? 0).toString().padStart(3, " ")}/100   Status: ${(created.attempt_status || "Completed").padEnd(14, " ")} │`);

    // Module-specific data summaries on console
    if (module.id === 1 && created.scores_breakdown) {
      const sb = created.scores_breakdown;
      const tel = created.telemetry;
      console.log(`│ SPAD:      Yellow: ${sb.yellow_recognition_score}/15 | Horn: ${sb.horn_usage_score}/10 | React: ${sb.reaction_time_score}/15 | Red Stop: ${sb.red_signal_stop_score}/25 │`);
      console.log(`│ Telemetry: Max: ${tel?.max_speed_kph?.toFixed(1)} km/h | Emer Brakes: ${tel?.emergency_brake_count ?? 0} | Harsh: ${tel?.harsh_braking_events ?? 0} │`);
    } else if (module.id === 2 && created.marksBreakdown) {
      const mb = created.marksBreakdown;
      console.log(`│ LC Gate:   Horn: ${mb.hornMarks}/${mb.hornMaxMarks} | Signal: ${mb.signalMarks}/${mb.signalMaxMarks} | Reaction: ${mb.reactionMarks}/${mb.reactionMaxMarks} | Brake: ${mb.brakeMarks}/${mb.brakeMaxMarks} │`);
    } else if (module.id === 3 && created.marksBreakdown) {
      const mb = created.marksBreakdown;
      console.log(`│ 10-Stage:  Departure: ${mb.starterSignalDeparture}/${mb.starterSignalDepartureMax} | Red Stop: ${mb.firstRedFullStop}/${mb.firstRedFullStopMax} | Wait 20s: ${mb.waiting20SecondsAtRed}/${mb.waiting20SecondsAtRedMax} │`);
      console.log(`│ Outcome:   Safe Stop: ${mb.accidentPreventionSafeStop}/${mb.accidentPreventionSafeStopMax} | Collision: ${created.summary?.collision_detected ? "YES" : "NO"} │`);
    } else if (module.id === 4 && created.scores_breakdown) {
      const sb = created.scores_breakdown;
      const tel = created.telemetry;
      console.log(`│ Derail:    Detonator: ${sb.firecracker_reaction_score}/15 | Deceleration: ${sb.brake_speed_reduction_score}/15 | Stop: ${sb.collision_safe_stop_score}/40 │`);
      console.log(`│ Status:    ${created.summary?.safe_stop_detected ? "SAFE STOP BEFORE OBSTRUCTION" : "COLLISION WITH DERAILED ROLLING STOCK"} | Max: ${tel?.max_speed_kph?.toFixed(1)} km/h │`);
    } else if (module.id === 5 && created.scores_breakdown) {
      const sb = created.scores_breakdown;
      const crit = created.summary?.critical_failure ? `⚠️ ${created.summary.critical_failure_reason}` : "Safe Stop";
      console.log(`│ Semi-Auto: Signal: ${sb.signal_observation_score}/9 | 2x Yellow: ${sb.max_speed_limit_score}/12 | Brake Regen: ${sb.brake_regen_score}/40 │`);
      console.log(`│ Red/Restr: Red Stop: ${sb.red_signal_score}/18 | Caution Speed: ${sb.restricted_speed_score}/8 | Incident: ${crit.padEnd(16, " ")} │`);
    }

    if (created.mistakes && created.mistakes.length > 0) {
      const mistakeStr = created.mistakes
        .map((m) => {
          if (typeof m === "string") return m;
          const pen = m.penalty !== undefined && m.penalty > 0 ? ` (-${Math.abs(m.penalty)} pts)` : "";
          return `${m.description || m.type || "Violation"}${pen}`;
        })
        .join("; ");
      const truncated = mistakeStr.length > 56 ? `${mistakeStr.substring(0, 53)}...` : mistakeStr;
      console.log(`│ Mistakes:  ${truncated.padEnd(58, " ")} │`);
    } else {
      console.log(`│ Mistakes:  None (Clean Run)                                         │`);
    }

    if (showJson || verbose) {
      console.log(`├───────────────────────────────────────────────────────────────────────┤`);
      console.log(`│ Raw JSON Payload:                                                     │`);
      const formattedJson = JSON.stringify(payload, null, 2);
      formattedJson.split("\n").forEach((line) => {
        console.log(`│ ${line}`);
      });
    }

    console.log(`└───────────────────────────────────────────────────────────────────────┘\n`);
  }

  const avgScore = (resultsSummary.totalScore / countToGenerate).toFixed(1);
  const passPercentage = ((resultsSummary.passed / countToGenerate) * 100).toFixed(1);

  console.log(`========================================================================`);
  console.log(`🎉  INJECTION COMPLETE!`);
  console.log(`========================================================================`);
  console.log(`📊 Total Injected: ${countToGenerate}`);
  console.log(`✅ Passed:         ${resultsSummary.passed} (${passPercentage}%)`);
  console.log(`❌ Failed:         ${resultsSummary.failed}`);
  console.log(`⏳ In Progress:    ${resultsSummary.inProgress}`);
  console.log(`📈 Average Score:  ${avgScore} / 100`);
  console.log(`========================================================================`);
  console.log(`\n💡 You can view these attempts live in the simulator dashboard:`);
  console.log(`   - Admin Attempts: http://localhost:3000/admin/attempts`);
  console.log(`   - User Dashboard: http://localhost:3000/user/dashboard\n`);

  process.exit(0);
}

injectAttempts().catch((err) => {
  console.error("\n❌ Injection failed:", err);
  process.exit(1);
});
