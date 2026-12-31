import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import Database from "better-sqlite3";
import { SqliteAdapter } from "@/lib/db/sqlite";
import { extractVisitedObjectsFromPayload } from "@/lib/objectVisitIngest";

test("extractVisitedObjectsFromPayload supports all Unity name keys and legacy payloads without names", () => {
  const keyAliases = [
    ["object_name", "Coupler Operating / Lifting Lever Assembly (Front)"],
    ["objectName", "Pneumatic Uncoupling Lever Mechanism"],
    ["equipment_name", "Loco Pilot Crew Cooling Fan (Left Side)"],
    ["equipmentName", "Master Controller Reverser Handle"],
    ["display_name", "Twin Beam LED Headlight Assembly"],
    ["displayName", "Cattle / Obstacle Guard (Front Buffer Beam)"],
    ["name", "Pantograph 1 Roof Raising Mechanism"],
    ["label", "Harmonic Filter Cubicle Door & Fuse Block"],
    ["title", "High-Tension Room 1 Oil Level Sight Glass"],
  ] as const;

  for (const [key, expectedName] of keyAliases) {
    const items = extractVisitedObjectsFromPayload({
      object_id: "WAP7_EXT_FRONT_TEST",
      [key]: expectedName,
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].object_id, "WAP7_EXT_FRONT_TEST");
    assert.equal(items[0].object_name, expectedName);
  }

  // Legacy payload without any name
  const legacyItems = extractVisitedObjectsFromPayload({
    object_id: "WAP7_EXT_FRONT_BUFFER",
    submodule_id: "Exterior_Front",
  });
  assert.equal(legacyItems.length, 1);
  assert.equal(legacyItems[0].object_id, "WAP7_EXT_FRONT_BUFFER");
  assert.equal(legacyItems[0].object_name, null);

  // Ignores echoed raw ID as name
  const echoedItems = extractVisitedObjectsFromPayload({
    object_id: "WAP7_EXT_FRONT_BUFFER",
    display_name: "WAP7_EXT_FRONT_BUFFER",
  });
  assert.equal(echoedItems[0].object_name, null);

  // Array payload support (visited_objects)
  const batchItems = extractVisitedObjectsFromPayload({
    submodule_id: "Interior",
    visited_objects: [
      {
        objectId: "WAP7_INT_LOCO_SEAT",
        objectName: "Loco Pilot Ergonomic Adjustable Seat (Left Cab)",
      },
      {
        object_id: "WAP7_INT_HORN",
        label: "Dual-Tone Air Horn Foot Pedal / Valve",
      },
    ],
  });
  assert.equal(batchItems.length, 2);
  assert.equal(
    batchItems[0].object_name,
    "Loco Pilot Ergonomic Adjustable Seat (Left Cab)",
  );
  assert.equal(
    batchItems[1].object_name,
    "Dual-Tone Air Horn Foot Pedal / Valve",
  );
});

test("SqliteAdapter safely migrates object_visits.object_name and preserves Unity & catalog name priority", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "itarsi-vr-name-"));
  const dbPath = path.join(tmpDir, "test.db");

  let adapter: SqliteAdapter | null = null;
  try {
    // 1. Simulate legacy DB without object_name column on object_visits
    const legacyRaw = new Database(dbPath);
    legacyRaw.exec(`
      CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL DEFAULT 'x',
        role TEXT NOT NULL DEFAULT 'crew',
        last_login DATETIME DEFAULT NULL,
        status BOOLEAN NOT NULL DEFAULT 1,
        name TEXT DEFAULT NULL,
        division TEXT DEFAULT NULL,
        designation TEXT DEFAULT NULL,
        interior_module_allowed BOOLEAN NOT NULL DEFAULT 1,
        cab_familiarization_allowed BOOLEAN NOT NULL DEFAULT 1,
        exterior_module_allowed BOOLEAN NOT NULL DEFAULT 1,
        exterior_top_view_allowed BOOLEAN NOT NULL DEFAULT 1,
        exterior_right_view_allowed BOOLEAN NOT NULL DEFAULT 1,
        exterior_front_view_allowed BOOLEAN NOT NULL DEFAULT 1,
        exterior_under_frame_view_allowed BOOLEAN NOT NULL DEFAULT 1,
        starting_procedure_allowed BOOLEAN NOT NULL DEFAULT 1,
        starting_procedure_mode_allowed BOOLEAN NOT NULL DEFAULT 1,
        node_information_allowed BOOLEAN NOT NULL DEFAULT 1,
        node_animation_mode_allowed BOOLEAN NOT NULL DEFAULT 1,
        machine_room_allowed BOOLEAN NOT NULL DEFAULT 1,
        machine_room_1_allowed BOOLEAN NOT NULL DEFAULT 1,
        machine_room_2_allowed BOOLEAN NOT NULL DEFAULT 1
      );
      CREATE TABLE attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        attempt_number INTEGER DEFAULT 1,
        user_id INTEGER NOT NULL,
        module_id INTEGER NOT NULL,
        started_at DATETIME,
        ended_at DATETIME,
        result VARCHAR DEFAULT 'IN PROGRESS',
        steps JSON DEFAULT '[]',
        attempt_status VARCHAR DEFAULT 'Running',
        last_seen_at DATETIME DEFAULT NULL,
        end_reason VARCHAR DEFAULT NULL
      );
      CREATE TABLE object_visits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        attempt_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        module_id INTEGER NOT NULL,
        submodule_id TEXT DEFAULT NULL,
        object_id TEXT NOT NULL,
        visited_at DATETIME NOT NULL,
        UNIQUE(attempt_id, module_id, object_id)
      );
      INSERT INTO users (id, email, role) VALUES (2, 'dhiren@itarsi.com', 'crew');
      INSERT INTO attempts (id, user_id, module_id, started_at, attempt_status) VALUES (15, 2, 2, '2026-12-31T09:00:00Z', 'Running');
      INSERT INTO attempts (id, user_id, module_id, started_at, attempt_status) VALUES (16, 2, 1, '2026-12-31T09:45:00Z', 'Running');
      INSERT INTO object_visits (attempt_id, user_id, module_id, submodule_id, object_id, visited_at)
        VALUES (15, 2, 2, 'Exterior_Front', 'WAP7_EXT_FRONT_LEGACY_OBJ', '2026-12-31T09:05:00Z');
    `);
    legacyRaw.close();

    // 2. Run SqliteAdapter init twice (migration must be idempotent)
    adapter = new SqliteAdapter(dbPath);
    await adapter.init();
    await adapter.init();

    // 3. Record visit WITH full Unity name -> saves object_name AND inserts into empty catalog
    const fullUnityName =
      "Coupler Operating / Lifting Lever Mechanism — Front Side Assembly (Full Verbatim Name)";
    const visit1 = await adapter.recordObjectVisit({
      attempt_id: 15,
      user_id: 2,
      module_id: 2,
      submodule_id: "Exterior_Front",
      object_id: "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
      object_name: fullUnityName,
    });
    assert.equal(visit1.inserted, true);
    assert.equal(visit1.visit.object_name, fullUnityName);
    assert.equal(visit1.visit.equipment_name, fullUnityName);

    // 4. Record visit WITHOUT name (legacy payload) -> still accepted
    const visitNoName = await adapter.recordObjectVisit({
      attempt_id: 15,
      user_id: 2,
      module_id: 2,
      submodule_id: "Exterior_Front",
      object_id: "WAP7_EXT_FRONT_BUFFER",
      object_name: null,
    });
    assert.equal(visitNoName.inserted, true);
    assert.equal(visitNoName.visit.object_name, null);

    // 5. Verify admin-uploaded catalog name is NEVER overwritten by Unity visit name
    const visitKavach = await adapter.recordObjectVisit({
      attempt_id: 16,
      user_id: 2,
      module_id: 1,
      submodule_id: "Interior",
      object_id: "WAP7_INT_INST_KAVACH",
      object_name: "Unity Display Unit Kavach (Cab-1)",
    });
    assert.equal(
      visitKavach.visit.object_name,
      "Unity Display Unit Kavach (Cab-1)",
    );
    // Seeded catalog name MUST remain untouched
    assert.equal(
      visitKavach.visit.equipment_name,
      "Kavach (TCAS) Display & Unit",
    );

    const attempt16Visits = await adapter.getObjectVisitsByAttempt(
      16,
      1,
      "Interior",
    );
    const kavachSummaryItem = attempt16Visits.visited_objects.find(
      (o) => o.object_id === "WAP7_INT_INST_KAVACH",
    );
    assert.equal(
      kavachSummaryItem?.object_name,
      "Unity Display Unit Kavach (Cab-1)",
    );
    assert.equal(
      kavachSummaryItem?.equipment_name,
      "Kavach (TCAS) Display & Unit",
    );
  } finally {
    const internalDb = (adapter as unknown as { db?: { close?: () => void } })
      ?.db;
    internalDb?.close?.();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
