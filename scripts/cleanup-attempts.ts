import fs from "fs";
import path from "path";

// Load .env file into process.env if present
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
  getAllAttempts,
  getAllUsers,
  deleteAttempt,
  getDatabaseConfig,
  getAdapter,
} from "../src/lib/db";
import { MODULE_CATALOG } from "../src/lib/constants";
import { Attempt } from "../src/types";

// CLI Help banner
function printHelp() {
  console.log(`
========================================================================
  🚂 Firozpur Railway Sim — Attempts Cleanup Tool
========================================================================

Usage:
  npx tsx scripts/cleanup-attempts.ts [options]
  npm run cleanup:attempts -- [options]

Options:
  --all, -a                 Delete ALL attempts from the database (default action if no filter)
  --user=<id|email>, -u     Delete attempts belonging to a specific user ID or email
  --module=<id|name>, -m    Delete attempts for a specific module (e.g. 1, 2, 'spad', 'lc_gate')
  --id=<number>             Delete a single attempt by its ID
  --result=<PASS|FAIL>      Delete attempts matching assessment result (PASS, FAIL, FAIL_SPAD)
  --status=<status>         Delete attempts matching status (e.g. 'Completed', 'Failed')
  --days=<number>           Delete attempts created more than N days ago
  --reset-sequence, -r      Reset auto-increment ID counter after deleting all attempts
  --dry-run, -d             Preview which attempts will be deleted without making changes
  --help, -h                Show this help message

Examples:
  # 1. Preview deleting all attempts without changing anything:
  npm run cleanup:attempts -- --all --dry-run

  # 2. Delete all attempts and reset ID sequence to start from 1:
  npm run cleanup:attempts -- --all --reset-sequence

  # 3. Clean up attempts only for Module 1 (SPAD):
  npm run cleanup:attempts -- --module=1

  # 4. Clean up attempts for a specific crew user:
  npm run cleanup:attempts -- --user=john.trainee@gmail.com

  # 5. Clean up failed attempts older than 14 days:
  npm run cleanup:attempts -- --result=FAIL --days=14
========================================================================
`);
}

// Argument parser
function parseArgs() {
  const rawArgs = process.argv.slice(2);
  const args: Record<string, string | boolean> = {};

  for (let i = 0; i < rawArgs.length; i++) {
    const arg = rawArgs[i];
    if (arg === "--help" || arg === "-h") {
      args.help = true;
    } else if (arg === "--all" || arg === "-a") {
      args.all = true;
    } else if (arg === "--dry-run" || arg === "-d") {
      args.dryRun = true;
    } else if (arg === "--reset-sequence" || arg === "-r") {
      args.resetSequence = true;
    } else if (arg.startsWith("--user=")) {
      args.user = arg.substring(7);
    } else if (arg === "-u" && i + 1 < rawArgs.length) {
      args.user = rawArgs[++i];
    } else if (arg.startsWith("--module=")) {
      args.module = arg.substring(9);
    } else if (arg === "-m" && i + 1 < rawArgs.length) {
      args.module = rawArgs[++i];
    } else if (arg.startsWith("--id=")) {
      args.id = arg.substring(5);
    } else if (arg.startsWith("--result=")) {
      args.result = arg.substring(9);
    } else if (arg.startsWith("--status=")) {
      args.status = arg.substring(9);
    } else if (arg.startsWith("--days=")) {
      args.days = arg.substring(7);
    } else if (arg.startsWith("--older-than=")) {
      args.days = arg.substring(13);
    }
  }

  return args;
}

// Resolve module filter to numeric ID
function resolveModuleId(modInput?: string | boolean): number | null {
  if (!modInput || typeof modInput !== "string") return null;
  const num = parseInt(modInput, 10);
  if (!isNaN(num)) return num;

  const clean = modInput.toLowerCase().replace(/[^a-z0-9]/g, "");
  const found = MODULE_CATALOG.find(
    (m) =>
      m.key.toLowerCase().replace(/[^a-z0-9]/g, "").includes(clean) ||
      m.name.toLowerCase().replace(/[^a-z0-9]/g, "").includes(clean),
  );

  return found ? found.id : null;
}

// Reset sequence in DB (SQLite or Postgres)
async function resetSequence(config: any) {
  try {
    const adapter = getAdapter();
    if (config.dialect === "sqlite") {
      const db = (adapter as any).getDb?.();
      if (db) {
        db.prepare("DELETE FROM sqlite_sequence WHERE name = 'attempts'").run();
        console.log("   🔄 Reset SQLite auto-increment sequence for 'attempts' table.");
      }
    } else if (config.dialect === "postgres") {
      const pool = (adapter as any).pool;
      if (pool) {
        await pool.query("ALTER SEQUENCE attempts_id_seq RESTART WITH 1");
        console.log("   🔄 Reset PostgreSQL sequence 'attempts_id_seq' to 1.");
      }
    }
  } catch (err: any) {
    console.warn("   ⚠️ Note on sequence reset:", err.message);
  }
}

async function runCleanup() {
  const args = parseArgs();

  if (args.help) {
    printHelp();
    return;
  }

  const isDryRun = Boolean(args.dryRun);
  const shouldResetSequence = Boolean(args.resetSequence);
  const dbConfig = getDatabaseConfig();

  console.log(`\n========================================================================`);
  console.log(`🧹 Firozpur Railway Sim — Database Attempts Cleanup`);
  console.log(`========================================================================`);
  console.log(`  • Database Dialect : ${dbConfig.dialect.toUpperCase()}`);
  if (dbConfig.dialect === "postgres" && dbConfig.connectionString) {
    const masked = dbConfig.connectionString.replace(/:([^:@]+)@/, ":****@");
    console.log(`  • Connection String : ${masked}`);
  } else {
    console.log(`  • SQLite File Path : ${dbConfig.filePath || "firozpur_railway_sim.db"}`);
  }
  console.log(`  • Mode              : ${isDryRun ? "🔍 DRY-RUN (No changes will be saved)" : "⚡ LIVE CLEANUP"}`);
  console.log(`------------------------------------------------------------------------`);

  // Fetch all current attempts & users
  const allAttempts = await getAllAttempts();
  const allUsers = await getAllUsers();

  console.log(`📊 Found ${allAttempts.length} total attempt records in database.`);

  if (allAttempts.length === 0) {
    console.log(`✨ The attempts table is already completely clean! Nothing to delete.`);
    process.exit(0);
  }

  // Filter attempts to target
  let filteredAttempts: Attempt[] = [...allAttempts];
  const appliedFilters: string[] = [];

  // Filter 1: Attempt ID
  if (args.id) {
    const targetId = parseInt(String(args.id), 10);
    filteredAttempts = filteredAttempts.filter((a) => a.id === targetId);
    appliedFilters.push(`Attempt ID = ${targetId}`);
  }

  // Filter 2: User ID or Email
  if (args.user) {
    const userStr = String(args.user).trim().toLowerCase();
    const userIdNum = parseInt(userStr, 10);
    
    let targetUserId = !isNaN(userIdNum) ? userIdNum : null;
    if (!targetUserId) {
      const matchedUser = allUsers.find((u) => u.email.toLowerCase() === userStr);
      if (matchedUser) {
        targetUserId = matchedUser.id;
      }
    }

    if (targetUserId !== null) {
      filteredAttempts = filteredAttempts.filter((a) => a.user_id === targetUserId);
      appliedFilters.push(`User ID = ${targetUserId} (${userStr})`);
    } else {
      filteredAttempts = filteredAttempts.filter(
        (a) => a.user_email?.toLowerCase() === userStr,
      );
      appliedFilters.push(`User Email = ${userStr}`);
    }
  }

  // Filter 3: Module ID
  if (args.module) {
    const targetModuleId = resolveModuleId(args.module);
    if (targetModuleId !== null) {
      filteredAttempts = filteredAttempts.filter((a) => a.module_id === targetModuleId);
      const modInfo = MODULE_CATALOG.find((m) => m.id === targetModuleId);
      appliedFilters.push(`Module = [${targetModuleId}] ${modInfo?.name || ""}`);
    } else {
      console.warn(`⚠️ Warning: Could not resolve module "${args.module}".`);
    }
  }

  // Filter 4: Result (PASS, FAIL, etc.)
  if (args.result) {
    const targetResult = String(args.result).trim().toUpperCase();
    filteredAttempts = filteredAttempts.filter(
      (a) =>
        (a.assessment_result || a.result || "").toUpperCase() === targetResult,
    );
    appliedFilters.push(`Result = ${targetResult}`);
  }

  // Filter 5: Status
  if (args.status) {
    const targetStatus = String(args.status).trim().toLowerCase();
    filteredAttempts = filteredAttempts.filter(
      (a) => (a.attempt_status || "").toLowerCase() === targetStatus,
    );
    appliedFilters.push(`Status = ${args.status}`);
  }

  // Filter 6: Older than N days
  if (args.days) {
    const daysNum = parseFloat(String(args.days));
    if (!isNaN(daysNum) && daysNum > 0) {
      const cutoffTime = Date.now() - daysNum * 24 * 60 * 60 * 1000;
      filteredAttempts = filteredAttempts.filter((a) => {
        const timestamp = a.started_at || (a as any).timestamp;
        if (!timestamp) return false;
        const recordTime = new Date(timestamp).getTime();
        return !isNaN(recordTime) && recordTime < cutoffTime;
      });
      appliedFilters.push(`Older than ${daysNum} days`);
    }
  }

  if (appliedFilters.length > 0) {
    console.log(`🎯 Active filters:\n   - ` + appliedFilters.join("\n   - "));
  } else {
    console.log(`🎯 Target: ALL attempts (Full Purge)`);
  }

  console.log(`\n🔎 Matching records to remove: ${filteredAttempts.length} of ${allAttempts.length}`);

  if (filteredAttempts.length === 0) {
    console.log(`\nℹ️  No attempts matched the specified criteria. Nothing to delete.`);
    process.exit(0);
  }

  // Print sample of matching records
  console.log(`\n📋 Preview of records to be deleted:`);
  console.table(
    filteredAttempts.slice(0, 10).map((a) => ({
      ID: a.id,
      "User Email": a.user_email || `User #${a.user_id}`,
      Module: `[${a.module_id}] ${a.module_name}`,
      Score: a.score,
      Result: a.assessment_result || a.result,
      Date: (a.started_at || "").substring(0, 19).replace("T", " "),
    })),
  );
  if (filteredAttempts.length > 10) {
    console.log(`   ... and ${filteredAttempts.length - 10} more records.`);
  }

  if (isDryRun) {
    console.log(`\n🔍 [DRY RUN COMPLETED] ${filteredAttempts.length} attempts would be deleted.`);
    console.log(`To actually execute this deletion, run the command without the --dry-run flag.`);
    process.exit(0);
  }

  // Execute Deletion
  console.log(`\n🚀 Deleting ${filteredAttempts.length} attempt records...`);
  let deletedCount = 0;
  let failedCount = 0;

  for (const attempt of filteredAttempts) {
    try {
      const success = await deleteAttempt(attempt.id);
      if (success) {
        deletedCount++;
      } else {
        failedCount++;
      }
    } catch (err: any) {
      console.error(`❌ Error deleting attempt ID ${attempt.id}:`, err.message);
      failedCount++;
    }
  }

  console.log(`\n✅ Cleanup complete!`);
  console.log(`   • Successfully deleted : ${deletedCount}`);
  if (failedCount > 0) {
    console.log(`   • Failed deletions     : ${failedCount}`);
  }

  const remainingAttempts = await getAllAttempts();
  console.log(`   • Remaining attempts   : ${remainingAttempts.length}`);

  // If table is completely cleared or user specified --reset-sequence, reset ID counter
  if (remainingAttempts.length === 0 || shouldResetSequence) {
    await resetSequence(dbConfig);
  }

  console.log(`========================================================================\n`);
  process.exit(0);
}

runCleanup().catch((err) => {
  console.error("\n💥 Fatal error during cleanup script:", err);
  process.exit(1);
});
