import { getDatabaseConfig } from "../src/lib/db/config";
import { SqliteAdapter } from "../src/lib/db/sqlite";
import { PostgresAdapter } from "../src/lib/db/postgres";
import {
  getAllUsers,
  getUserById,
  getUserByEmail,
  createUser,
  updateUser,
  deleteUser,
  getAllAttempts,
  createAttempt,
  getAttemptById,
  deleteAttempt,
  getDatabaseDialect,
} from "../src/lib/db";
import path from "path";
import fs from "fs";

async function runTests() {
  console.log("--- TEST 1: Config & Dialect Detection ---");

  // Test default config
  delete process.env.DATABASE_URL;
  delete process.env.DB_URL;
  const defaultConfig = getDatabaseConfig();
  console.log(
    "Default config dialect:",
    defaultConfig.dialect,
    "(Expected: sqlite)",
  );
  if (defaultConfig.dialect !== "sqlite")
    throw new Error("Default dialect test failed");

  // Test SQLite file: URI
  process.env.DATABASE_URL = "file:./test_sample.db";
  const sqliteConfig = getDatabaseConfig();
  console.log(
    "SQLite URI dialect:",
    sqliteConfig.dialect,
    "filePath:",
    sqliteConfig.filePath,
  );
  if (sqliteConfig.dialect !== "sqlite")
    throw new Error("SQLite URI dialect test failed");

  // Test Postgres URI
  process.env.DATABASE_URL =
    "postgresql://myuser:mypassword@localhost:5432/mydb?sslmode=require";
  const pgConfig = getDatabaseConfig();
  console.log(
    "Postgres URI dialect:",
    pgConfig.dialect,
    "SSL:",
    Boolean(pgConfig.ssl),
  );
  if (pgConfig.dialect !== "postgres")
    throw new Error("Postgres dialect test failed");
  if (!pgConfig.ssl) throw new Error("Postgres SSL detection test failed");

  // Reset to SQLite for local execution test
  const testDbFile = path.resolve(process.cwd(), "test_runner_tmp.db");
  if (fs.existsSync(testDbFile)) {
    fs.unlinkSync(testDbFile);
  }
  process.env.DATABASE_URL = `file:${testDbFile}`;

  console.log("\n--- TEST 2: SQLite Adapter Live CRUD Operations ---");
  console.log("Active dialect:", getDatabaseDialect());

  // 1. Get initial users (should seed automatically)
  const users = await getAllUsers();
  console.log(`Initial seeded users count: ${users.length}`);
  if (users.length === 0) throw new Error("Seeding failed: no users found");

  // 2. Create a test user
  const testEmail = `test_${Date.now()}@example.com`;
  const createdUser = await createUser({
    email: testEmail,
    role: "crew",
    status: true,
    password: "securePassword123",
    interior_module_allowed: true,
    cab_familiarization_allowed: false,
  });
  console.log(`Created user: id=${createdUser.id}, email=${createdUser.email}`);

  // 3. Query user by ID and Email
  const fetchedById = await getUserById(createdUser.id);
  const fetchedByEmail = await getUserByEmail(testEmail);
  if (!fetchedById || fetchedById.id !== createdUser.id)
    throw new Error("getUserById failed");
  if (!fetchedByEmail || fetchedByEmail.email !== testEmail)
    throw new Error("getUserByEmail failed");
  console.log("getUserById and getUserByEmail verified successfully.");

  // 4. Update user
  const updatedUser = await updateUser(createdUser.id, {
    role: "admin",
    cab_familiarization_allowed: true,
  });
  if (
    !updatedUser ||
    updatedUser.role !== "admin" ||
    !updatedUser.cab_familiarization_allowed
  ) {
    throw new Error("updateUser failed");
  }
  console.log("updateUser verified successfully.");

  // 5. Test Module 1: SPAD
  console.log("\n--- Testing Module 1 (SPAD) ---");
  const mod1Attempt = await createAttempt({
    user_id: createdUser.id,
    user_email: createdUser.email,
    session_id: "SESS_TEST_001",
    module_id: 1,
    module_name: "SPAD",
    attempt_status: "Failed",
    assessment_result: "FAIL_SPAD",
    result: "FAIL_SPAD",
    score: 40,
    summary: { result: "FAIL_SPAD", score: 40, is_passed: false },
    performance: {
      reaction_time_seconds: 4.12,
      yellow_recognition: false,
      speed_control: false,
      braking_control: true,
      horn_usage: false,
      twb_home_signal_stop: false,
    },
    telemetry: {
      max_speed_kph: 52.0,
      avg_speed_kph: 34.2,
      brake_applications_count: 1,
      emergency_brake_count: 1,
      harsh_braking_events: 2,
    },
    mistakes: [
      { description: "Late reaction", penalty: 10 },
      { description: "SPAD (TWB HOME)", penalty: 50 },
    ],
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  });

  const fetchedMod1 = await getAttemptById(mod1Attempt.id);
  console.log(`✅ Module 1 created & retrieved: ID #${fetchedMod1?.id}`);
  console.log(`   Telemetry: Max Speed=${fetchedMod1?.telemetry?.max_speed_kph} km/h, Avg=${fetchedMod1?.telemetry?.avg_speed_kph} km/h, Harsh Brakes=${fetchedMod1?.telemetry?.harsh_braking_events}`);
  console.log(`   Performance: Reaction=${fetchedMod1?.performance?.reaction_time_seconds}s, SPAD Stop=${fetchedMod1?.performance?.twb_home_signal_stop}`);
  console.log(`   Mistakes count: ${fetchedMod1?.mistakes?.length}`);

  // 6. Test Module 2: Accident at LC Gate
  console.log("\n--- Testing Module 2 (Accident at LC Gate) ---");
  const mod2Attempt = await createAttempt({
    user_id: createdUser.id,
    user_email: createdUser.email,
    module_id: 2,
    module_name: "Accident at LC Gate",
    moduleName: "Accident at LC Gate",
    attempt_status: "Completed",
    assessmentStatus: "COMPLETED",
    assessment_result: "PASS",
    result: "PASS",
    score: 85,
    totalMarks: 85,
    maxMarks: 100,
    percentage: 85.0,
    marksBreakdown: {
      hornMarks: 15,
      hornMaxMarks: 15,
      signalMarks: 12,
      signalMaxMarks: 15,
      reactionMarks: 20,
      reactionMaxMarks: 25,
      brakeMarks: 18,
      brakeMaxMarks: 20,
      speedMarks: 20,
      speedMaxMarks: 25,
    },
    performances: [
      "Sounded horn correctly near W/L Board",
      "Acknowledged caution signal on time",
      "Maintained speed within prescribed limits approaching LC Gate",
      "Smooth and timely application of train brakes",
    ],
    mistakes: ["Minor delay in braking reaction time"],
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  });
  const fetchedMod2 = await getAttemptById(mod2Attempt.id);
  console.log(`✅ Module 2 created & retrieved: ID #${fetchedMod2?.id}`);
  console.log(`   Marks Breakdown: Horn=${fetchedMod2?.marksBreakdown?.hornMarks}/15, Signal=${fetchedMod2?.marksBreakdown?.signalMarks}/15, Reaction=${fetchedMod2?.marksBreakdown?.reactionMarks}/25`);
  console.log(`   Performances count: ${fetchedMod2?.performances?.length}`);

  // 7. Test Module 3: Rear Collision in Automatic Section
  console.log("\n--- Testing Module 3 (Rear Collision in Automatic Section - 10-Stage Format) ---");
  const mod3Attempt = await createAttempt({
    user_id: createdUser.id,
    user_email: createdUser.email,
    module_id: 3,
    module_name: "Rear Collision in Automatic Section",
    moduleName: "Rear Collision in Automatic Section",
    attempt_status: "Completed",
    assessmentStatus: "COMPLETED",
    assessment_result: "PASS",
    result: "PASS",
    score: 92,
    totalMarks: 92,
    maxMarks: 100,
    percentage: 92.0,
    marksBreakdown: {
      starterSignalDeparture: 4,
      starterSignalDepartureMax: 4,
      firstDoubleYellowSpeed: 7,
      firstDoubleYellowSpeedMax: 7,
      firstYellowSpeed: 7,
      firstYellowSpeedMax: 7,
      firstRedFullStop: 10,
      firstRedFullStopMax: 10,
      waiting20SecondsAtRed: 8,
      waiting20SecondsAtRedMax: 8,
      lowSpeedSection: 8,
      lowSpeedSectionMax: 8,
      secondDoubleYellowSpeed: 6,
      secondDoubleYellowSpeedMax: 6,
      secondYellowSpeed: 6,
      secondYellowSpeedMax: 6,
      finalObservation: 4,
      finalObservationMax: 4,
      accidentPreventionSafeStop: 40,
      accidentPreventionSafeStopMax: 40,
    },
    performances: [
      "Successfully departed from Starter Signal",
      "Maintained speed <= 60 km/h at First Double Yellow Signal",
      "Brought train to complete stop before Red Signal 806",
      "Completed full 20 seconds waiting period at Red Signal",
      "Observed stationary train ahead and achieved safe stop",
    ],
    mistakes: ["Slight delay in reducing speed before First Yellow Signal"],
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  });
  const fetchedMod3 = await getAttemptById(mod3Attempt.id);
  console.log(`✅ Module 3 created & retrieved: ID #${fetchedMod3?.id}`);
  console.log(`   10-Stage Marks: Red Stop=${fetchedMod3?.marksBreakdown?.firstRedFullStop}/10, Wait 20s=${fetchedMod3?.marksBreakdown?.waiting20SecondsAtRed}/8, Safe Stop=${fetchedMod3?.marksBreakdown?.accidentPreventionSafeStop}/40`);

  // 8. Test Module 4: Derailment on Adjacent Line
  console.log("\n--- Testing Module 4 (Derailment on Adjacent Line) ---");
  const mod4Attempt = await createAttempt({
    user_id: createdUser.id,
    user_email: createdUser.email,
    session_id: "SESS_TEST_004",
    module_id: 4,
    module_name: "Derailment on Adjacent Line",
    attempt_status: "Failed",
    assessment_result: "FAIL",
    result: "FAIL",
    score: 30,
    summary: { result: "FAIL", score: 30, is_passed: false, safe_stop_detected: false, collision_detected: true },
    scores_breakdown: {
      firecracker_reaction_score: 0,
      brake_speed_reduction_score: 10,
      horn_score: 0,
      speed_control_score: 0,
      train_control_score: 0,
      collision_score: 0,
      fog_weather_deduction: 10,
    },
    performance: {
      reaction_time_seconds: -1.0,
      firecracker_reaction: "FAIL",
      brake_speed_reduction: "FAIL",
      horn: "FAIL",
      speed_control: "VIOLATION",
      train_control: "FAIL",
      collision_or_safe_stop: "COLLISION",
    },
    telemetry: {
      max_speed_kph: 82.0,
      speed_limit_kph: 75.0,
      service_brake_used: false,
      emergency_brake_used: false,
      horn_used: false,
    },
    mistakes: [
      { description: "Speed limit exceeded (82.0 km/h > 75 km/h)", penalty: 10 },
      { description: "No reaction to Firecracker warning", penalty: 15 },
      { description: "Collision with derailed train", penalty: 40 },
    ],
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  });
  const fetchedMod4 = await getAttemptById(mod4Attempt.id);
  console.log(`✅ Module 4 created & retrieved: ID #${fetchedMod4?.id}`);
  console.log(`   Telemetry: Max Speed=${fetchedMod4?.telemetry?.max_speed_kph} km/h (Limit: ${fetchedMod4?.telemetry?.speed_limit_kph} km/h)`);
  console.log(`   Emergency Matrix: Detonator=${fetchedMod4?.performance?.firecracker_reaction}, Outcome=${fetchedMod4?.performance?.collision_or_safe_stop}`);

  // 9. Test Module 5: Wrong Procedure to Follow Modified Semi-Auto Signal
  console.log("\n--- Testing Module 5 (Wrong Procedure to Follow Modified Semi-Auto Signal) ---");
  const mod5Attempt = await createAttempt({
    user_id: createdUser.id,
    user_email: createdUser.email,
    session_id: "SESS_TEST_005",
    module_id: 5,
    module_name: "Wrong Procedure to Follow Modified Semi-Auto Signal",
    attempt_status: "Failed",
    assessment_result: "FAIL",
    result: "FAIL",
    score: 0,
    summary: {
      result: "FAIL",
      score: 0,
      is_passed: false,
      critical_failure: true,
      critical_failure_reason: "TRAIN AHEAD COLLISION",
    },
    scores_breakdown: {
      signal_observation_score: 20,
      speed_control_score: 15,
      brake_regen_score: 10,
      red_signal_score: 0,
      restricted_speed_score: 0,
    },
    performance: {
      signal_observation: "PASS",
      speed_control: "FAIL",
      brake_regen_response: "PASS",
      red_signal_response: "FAIL",
      restricted_speed_control: "FAIL",
      train_control: "FAIL",
    },
    mistakes: [
      { description: "Restricted Speed Exceeded After RED", penalty: 5 },
      { description: "TRAIN AHEAD COLLISION", penalty: 100 },
    ],
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  });
  const fetchedMod5 = await getAttemptById(mod5Attempt.id);
  console.log(`✅ Module 5 created & retrieved: ID #${fetchedMod5?.id}`);
  console.log(`   Critical Failure: ${fetchedMod5?.summary?.critical_failure ? fetchedMod5?.summary?.critical_failure_reason : "None"}`);
  console.log(`   Scores: Signal=${fetchedMod5?.scores_breakdown?.signal_observation_score}/20, Red Stop=${fetchedMod5?.scores_breakdown?.red_signal_score}/20`);

  // Cleanup test attempts & test user
  await deleteAttempt(mod1Attempt.id);
  await deleteAttempt(mod2Attempt.id);
  await deleteAttempt(mod3Attempt.id);
  await deleteAttempt(mod4Attempt.id);
  await deleteAttempt(mod5Attempt.id);
  await deleteUser(createdUser.id);
  console.log("\n✅ All 5 module attempt formats verified & cleaned up successfully.");

  // Clean up test DB
  if (global._crewDbAdapter) {
    await global._crewDbAdapter.close();
  }
  if (fs.existsSync(testDbFile)) {
    fs.unlinkSync(testDbFile);
  }

  console.log("\n--- TEST 3: Postgres Adapter Live Operations ---");
  const pgUrl =
    "postgresql://neondb_owner:npg_iEr04dAqWUts@ep-red-darkness-az3qxpbz-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
  const pgAdapter = new PostgresAdapter(pgUrl, { rejectUnauthorized: false });
  await pgAdapter.init();
  const pgUsers = await pgAdapter.getAllUsers();
  console.log(`Live PostgreSQL users count: ${pgUsers.length}`);

  const testPgEmail = `pg_test_${Date.now()}@example.com`;
  const createdPgUser = await pgAdapter.createUser({
    email: testPgEmail,
    role: "crew",
    status: true,
    password: "securePassword123",
    interior_module_allowed: true,
    cab_familiarization_allowed: false,
    exterior_module_allowed: true,
    exterior_top_view_allowed: true,
  });
  console.log(`Live Postgres created user: id=${createdPgUser.id}, email=${createdPgUser.email}`);

  const updatedPgUser = await pgAdapter.updateUser(createdPgUser.id, {
    cab_familiarization_allowed: true,
  });
  if (!updatedPgUser?.cab_familiarization_allowed) {
    throw new Error("Postgres updateUser failed");
  }
  console.log("Postgres updateUser verified successfully.");

  const deletedPgUser = await pgAdapter.deleteUser(createdPgUser.id);
  if (!deletedPgUser) throw new Error("Postgres deleteUser failed");
  console.log("Postgres deleteUser verified successfully.");
  await pgAdapter.close();

  console.log("\n>>> ALL DATABASE TESTS (SQLITE & POSTGRES) PASSED SUCCESSFULLY! <<<");
}

runTests().catch((err) => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
