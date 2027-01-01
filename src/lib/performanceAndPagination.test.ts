import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { afterEach } from "node:test";
import { NextRequest } from "next/server";
import { MODULE_ID_TO_NAME } from "@/lib/constants";
import { invalidateUserCache } from "@/lib/db/index";
import { SqliteAdapter } from "@/lib/db/sqlite";
import { hashPassword } from "@/lib/db/utils";
import { proxy } from "@/proxy";

const tempDirs: string[] = [];

function makeTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "itarsi-perf-test-"));
  const dbPath = path.join(dir, "test.db");
  tempDirs.push(dir);
  return dbPath;
}

afterEach(() => {
  invalidateUserCache();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
});

test("SqliteAdapter creates required indexes and sets schema_metadata safely across repeated init()", async () => {
  const dbPath = makeTempDbPath();
  const adapter = new SqliteAdapter(dbPath);
  await adapter.init();
  await adapter.init();

  const Database = (await import("better-sqlite3")).default;
  const raw = new Database(dbPath, { readonly: true });
  const indexes = raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
    .all() as Array<{ name: string }>;
  const idxNames = new Set(indexes.map((i) => i.name));

  assert.equal(idxNames.has("idx_users_email"), true);
  assert.equal(idxNames.has("idx_users_lower_email"), true);
  assert.equal(idxNames.has("idx_attempts_user_id"), true);
  assert.equal(idxNames.has("idx_attempts_started_at"), true);
  assert.equal(idxNames.has("idx_object_visits_attempt_id"), true);
  assert.equal(idxNames.has("idx_mse_attempt_id"), true);
  assert.equal(idxNames.has("idx_equipment_catalog_object_id"), true);
  assert.equal(idxNames.has("idx_questionnaire_results_user_submitted"), true);

  const meta = raw
    .prepare("SELECT version FROM schema_metadata WHERE key = 'schema_version'")
    .get() as { version: string } | undefined;
  assert.ok(meta?.version);

  raw.close();
  await adapter.close();
});

test("paginates users (20/page) without leaking passwords and reports accurate stats", async () => {
  const dbPath = makeTempDbPath();
  const adapter = new SqliteAdapter(dbPath);
  await adapter.init();

  const baselineUsers = await adapter.getAllUsers();
  for (const u of baselineUsers) {
    assert.equal(u.password, undefined);
  }

  const prehashed = hashPassword("secret");
  const toAdd = 25 - baselineUsers.length;
  for (let i = 0; i < toAdd; i++) {
    await adapter.createUser({
      email: `crew_perf_${i}@itarsi.com`,
      role: "crew",
      status: i % 5 !== 0,
      password: prehashed,
    });
  }

  const page1 = await adapter.getUsersPaginated({ page: 1, limit: 20 });
  assert.equal(page1.items.length, 20);
  assert.equal(page1.pagination.total, 25);
  assert.equal(page1.pagination.total_pages, 2);
  assert.equal(page1.stats.total_users, 25);
  for (const u of page1.items) {
    assert.equal(u.password, undefined);
  }

  const page2 = await adapter.getUsersPaginated({ page: 2, limit: 20 });
  assert.equal(page2.items.length, 5);
  assert.equal(page2.pagination.page, 2);

  const filtered = await adapter.getUsersPaginated({
    page: 1,
    limit: 20,
    search: "crew_perf_1",
  });
  assert.ok(filtered.items.length > 0);
  assert.equal(
    filtered.items.every((u) => u.email.includes("crew_perf_1")),
    true,
  );

  await adapter.close();
});

test("paginates attempts (20/page), omits bloated raw_data in slim mode, and aggregates dashboard stats accurately", async () => {
  const dbPath = makeTempDbPath();
  const adapter = new SqliteAdapter(dbPath);
  await adapter.init();

  const prehashed = hashPassword("secret");
  const crew = await adapter.createUser({
    email: "perf.crew@itarsi.com",
    role: "crew",
    status: true,
    password: prehashed,
  });

  for (let i = 0; i < 23; i++) {
    const isPass = i % 2 === 0;
    const isRunning = i === 22;
    const moduleId = (i % 5) + 1;
    const created = await adapter.createAttempt({
      user_id: crew.id,
      user_email: crew.email,
      module_id: moduleId,
      module_name: MODULE_ID_TO_NAME[moduleId] || `Module ${moduleId}`,
      attempt_status: isRunning ? "Running" : "Ended",
      result: isRunning ? "IN PROGRESS" : isPass ? "PASS" : "FAIL",
      assessment_result: isRunning ? "IN PROGRESS" : isPass ? "PASS" : "FAIL",
      score: isRunning ? 0 : isPass ? 85 : 40,
      mistakes: [],
      started_at: new Date().toISOString(),
      performance: { speed_control: isPass },
    });
    if (i === 21) {
      await adapter.recordObjectVisit({
        attempt_id: created.id,
        user_id: crew.id,
        module_id: 2,
        submodule_id: "Exterior_Front",
        object_id: "WAP7_EXT_FRONT_CBC",
        object_name: "Center Buffer Coupler (CBC)",
      });
    }
  }

  const page1Slim = await adapter.getAttemptsPaginated({
    page: 1,
    limit: 20,
    slim: true,
  });
  assert.equal(page1Slim.items.length, 20);
  assert.equal(page1Slim.pagination.total, 23);
  assert.equal(page1Slim.pagination.total_pages, 2);
  assert.equal(page1Slim.items[0].raw_data, undefined);

  const page2Full = await adapter.getAttemptsPaginated({
    page: 2,
    limit: 20,
    userId: crew.id,
    slim: false,
    includeTelemetry: true,
  });
  assert.equal(page2Full.items.length, 3);

  const crewPage1 = await adapter.getAttemptsPaginated({
    page: 1,
    limit: 20,
    userId: crew.id,
    includeTelemetry: true,
  });
  const withVisit = crewPage1.items.find(
    (a) => (a.object_visits?.length || 0) > 0,
  );
  assert.ok(withVisit?.object_visits?.length);
  assert.equal(
    withVisit.object_visits[0].visited_objects[0].object_name,
    "Center Buffer Coupler (CBC)",
  );

  const dashStats = await adapter.getDashboardStats({ userId: crew.id });
  assert.equal(dashStats.total_attempts, 23);
  assert.equal(dashStats.running_attempts, 1);
  assert.equal(dashStats.total_successful, 11);
  assert.equal(dashStats.total_failed, 11);
  assert.equal(dashStats.recent_attempts_7_days, 23);

  await adapter.close();
});

test("proxy redirects unauthenticated /admin and /user navigations to /login and blocks crew from /admin", () => {
  const unauthAdmin = new NextRequest("https://example.com/admin/attempts");
  const r1 = proxy(unauthAdmin);
  assert.equal(r1.status, 307);
  assert.ok(r1.headers.get("location")?.includes("/login"));

  const unauthUser = new NextRequest("https://example.com/user/dashboard");
  const r2 = proxy(unauthUser);
  assert.equal(r2.status, 307);
  assert.ok(r2.headers.get("location")?.includes("/login"));

  const crewToken = Buffer.from(
    JSON.stringify({ id: 2, email: "user@gmail.com", role: "crew" }),
  ).toString("base64");
  const crewToAdmin = new NextRequest("https://example.com/admin/users", {
    headers: { Cookie: `auth_session=${crewToken}` },
  });
  const r3 = proxy(crewToAdmin);
  assert.equal(r3.status, 307);
  assert.ok(r3.headers.get("location")?.includes("/user/dashboard"));

  const adminToken = Buffer.from(
    JSON.stringify({ id: 1, email: "admin@gmail.com", role: "admin" }),
  ).toString("base64");
  const adminToAttempts = new NextRequest("https://example.com/admin/attempts", {
    headers: { Cookie: `auth_session=${adminToken}` },
  });
  const r4 = proxy(adminToAttempts);
  assert.equal(r4.status, 200);
});
