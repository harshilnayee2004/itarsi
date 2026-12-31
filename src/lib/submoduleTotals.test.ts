import assert from "node:assert/strict";
import test from "node:test";
import {
  getSubmoduleTotal,
  getVisitPercentage,
  OFFICIAL_SUBMODULE_TOTALS,
  resolveSubmoduleTotal,
} from "@/lib/submoduleTotals";

test("getSubmoduleTotal returns official totals when catalog is empty or unsynced", () => {
  assert.equal(getSubmoduleTotal("Exterior_Front", 0), 20);
  assert.equal(getSubmoduleTotal("Exterior_Front", null), 20);
  assert.equal(getSubmoduleTotal("Exterior_Front"), 20);

  assert.equal(getSubmoduleTotal("MachineRoom_2"), 22);
  assert.equal(getSubmoduleTotal("Machine_Room_2", null), 22);

  assert.equal(getSubmoduleTotal("Interior"), 103);
  assert.equal(getSubmoduleTotal("Interior", 4, false), 103);
});

test("getSubmoduleTotal covers all 9 official submodules and Unity spelling variants", () => {
  for (const [subId, expectedTotal] of Object.entries(
    OFFICIAL_SUBMODULE_TOTALS,
  )) {
    assert.equal(getSubmoduleTotal(subId, null), expectedTotal);
  }

  assert.equal(getSubmoduleTotal("Exterior Front", null), 20);
  assert.equal(getSubmoduleTotal("ExteriorTop", 0), 57);
  assert.equal(getSubmoduleTotal("Exterior Right", null), 53);
  assert.equal(getSubmoduleTotal("Exterior Under Frame", null), 218);
  assert.equal(getSubmoduleTotal("Starting Procedure", null), 8);
  assert.equal(getSubmoduleTotal("Node Information", null), 8);
  assert.equal(getSubmoduleTotal("MachineRoom_1", null), 28);
  assert.equal(getSubmoduleTotal("mr2", null), 22);
});

test("getSubmoduleTotal uses synced catalogCount when > 0 and fully synced", () => {
  const syncedRes = resolveSubmoduleTotal("Exterior_Front", 24, true);
  assert.deepEqual(syncedRes, {
    submoduleId: "Exterior_Front",
    total: 24,
    isExpected: false,
  });

  const unsyncedPartialRes = resolveSubmoduleTotal("Interior", 4, false);
  assert.deepEqual(unsyncedPartialRes, {
    submoduleId: "Interior",
    total: 103,
    isExpected: true,
  });
});

test("getSubmoduleTotal returns null for unknown or empty submodules", () => {
  assert.equal(getSubmoduleTotal("Unknown_Submodule", 10), null);
  assert.equal(getSubmoduleTotal("", 10), null);
  assert.equal(getSubmoduleTotal(null, null), null);
});

test("getVisitPercentage computes clamped percentage accurately", () => {
  assert.equal(getVisitPercentage(8, 20), 40);
  assert.equal(getVisitPercentage(9, 22), 41);
  assert.equal(getVisitPercentage(25, 20), 100);
  assert.equal(getVisitPercentage(8, null), null);
});
