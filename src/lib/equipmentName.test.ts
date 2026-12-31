import assert from "node:assert/strict";
import test from "node:test";
import {
  formatObjectsVisitedLabel,
  getDisplayObjectVisits,
  getEquipmentLabel,
  resolveVisitedObjectLabel,
} from "@/lib/equipmentName";

test("getEquipmentLabel returns catalog name verbatim when provided", () => {
  assert.deepEqual(
    getEquipmentLabel("WAP7_INT_INST_KAVACH", "Kavach (TCAS) Display & Unit"),
    {
      label: "Kavach (TCAS) Display & Unit",
      isFallback: false,
    },
  );
});

test("getEquipmentLabel generates readable fallback names for Exterior Front & MR2 examples", () => {
  const cases: Array<[string, string]> = [
    ["WAP7_EXT_FRONT_CBC", "CBC"],
    ["WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER", "Coupler Lifting Lever"],
    ["WAP7_EXT_FRONT_BUFFER", "Buffer"],
    ["WAP7_EXT_FRONT_HEADLIGHT", "Headlight"],
    ["WAP7_EXT_FRONT_EAGLE_GUARD", "Eagle Guard"],
    ["WAP7_EXT_FRONT_LOOK_OUT_GLASS", "Look Out Glass"],
    ["WAP7_EXT_FRONT_WIPER", "Wiper"],
    ["WAP7_EXT_FRONT_IV_ELECTRICAL_COUPLER", "IV Electrical Coupler"],
    ["WAP7_MR2_HARMONIC_FILTER_FB", "Harmonic Filter FB"],
    ["WAP7_MR2_HB1_PANEL", "HB1 Panel"],
  ];

  for (const [id, expectedLabel] of cases) {
    assert.deepEqual(getEquipmentLabel(id), {
      label: expectedLabel,
      isFallback: true,
    });
  }
});

test("getEquipmentLabel preserves numbers and all acronym rules (no-vowel <=4 & allow-list)", () => {
  assert.deepEqual(getEquipmentLabel("WAP7_MR1_TMB1_BLOWER", null), {
    label: "TMB1 Blower",
    isFallback: true,
  });
  assert.deepEqual(getEquipmentLabel("WAP7_MR2_MRB2_MOTOR", ""), {
    label: "MRB2 Motor",
    isFallback: true,
  });
  assert.deepEqual(getEquipmentLabel("wap7_machine_room_1_scmrB_unit"), {
    label: "SCMRB Unit",
    isFallback: true,
  });
  assert.deepEqual(getEquipmentLabel("WAP7_EXT_UNDER_FRAME_TM_BOX"), {
    label: "TM Box",
    isFallback: true,
  });
  assert.deepEqual(getEquipmentLabel("WAP7_EXT_UF_SAND_BOX"), {
    label: "Sand Box",
    isFallback: true,
  });
  assert.deepEqual(getEquipmentLabel("WAP7_INT_ENV_LED_LAMP"), {
    label: "LED Lamp",
    isFallback: true,
  });
});

test("getEquipmentLabel handles empty or null objectId safely", () => {
  assert.deepEqual(getEquipmentLabel("", null), {
    label: "Unknown object",
    isFallback: true,
  });
  assert.deepEqual(getEquipmentLabel(null, null), {
    label: "Unknown object",
    isFallback: true,
  });
  assert.deepEqual(getEquipmentLabel("   ", "   "), {
    label: "Unknown object",
    isFallback: true,
  });
});

test("generateAttemptPdfDoc includes readable Exterior Front names, Object IDs, and fallback footnote for Attempt #15", async () => {
  const { generateAttemptPdfDoc } = await import("@/lib/pdfGenerator");
  const attempt15 = {
    id: 15,
    user_id: 7,
    user_email: "dhiren@itarsi.com",
    module_id: 2,
    module_name: "Exterior Module",
    score: 85,
    result: "PASS",
    assessment_result: "PASS",
    attempt_status: "Ended",
    started_at: "2026-12-31T08:30:00.000Z",
    steps: [],
    mistakes: [],
    object_visits: [
      {
        module_id: 2,
        module_name: "Exterior Module",
        submodule_id: "Exterior_Front",
        submodule_name: "Exterior Front",
        visited_count: 8,
        total_objects: null,
        visited_object_ids: [
          "WAP7_EXT_FRONT_CBC",
          "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
          "WAP7_EXT_FRONT_BUFFER",
          "WAP7_EXT_FRONT_HEADLIGHT",
          "WAP7_EXT_FRONT_EAGLE_GUARD",
          "WAP7_EXT_FRONT_LOOK_OUT_GLASS",
          "WAP7_EXT_FRONT_WIPER",
          "WAP7_EXT_FRONT_IV_ELECTRICAL_COUPLER",
        ],
        visited_objects: [
          "WAP7_EXT_FRONT_CBC",
          "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
          "WAP7_EXT_FRONT_BUFFER",
          "WAP7_EXT_FRONT_HEADLIGHT",
          "WAP7_EXT_FRONT_EAGLE_GUARD",
          "WAP7_EXT_FRONT_LOOK_OUT_GLASS",
          "WAP7_EXT_FRONT_WIPER",
          "WAP7_EXT_FRONT_IV_ELECTRICAL_COUPLER",
        ].map((id) => ({
          object_id: id,
          equipment_name: null,
          display_name: id,
          submodule_id: "Exterior_Front",
          visited_at: "2026-12-31T08:31:00.000Z",
        })),
      },
    ],
  };

  const doc = generateAttemptPdfDoc(attempt15);
  const rawPdf = doc.output("arraybuffer");
  const pdfText = new TextDecoder("latin1").decode(rawPdf);

  assert.ok(
    pdfText.includes("Equipment name"),
    "PDF should have Equipment name column",
  );
  assert.ok(pdfText.includes("Object ID"), "PDF should have Object ID column");
  assert.ok(
    pdfText.includes("Coupler Lifting Lever"),
    "PDF should include Coupler Lifting Lever",
  );
  assert.ok(pdfText.includes("Eagle Guard"), "PDF should include Eagle Guard");
  assert.ok(
    pdfText.includes("IV Electrical Coupler"),
    "PDF should include IV Electrical Coupler",
  );
  assert.ok(
    pdfText.includes("WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER"),
    "PDF should preserve technical Object ID in its column",
  );
  assert.ok(
    pdfText.includes(
      "Some names are auto-generated from object IDs; catalog not yet synced.",
    ),
    "PDF should include fallback footnote when any row uses fallback",
  );
});

test("generateAttemptPdfDoc omits fallback footnote when all visited items have official catalog names", async () => {
  const { generateAttemptPdfDoc } = await import("@/lib/pdfGenerator");
  const attemptCatalogOnly = {
    id: 16,
    user_id: 7,
    user_email: "dhiren@itarsi.com",
    module_id: 1,
    module_name: "Interior Module",
    score: 95,
    result: "PASS",
    assessment_result: "PASS",
    attempt_status: "Ended",
    started_at: "2026-12-31T08:40:00.000Z",
    steps: [],
    mistakes: [],
    object_visits: [
      {
        module_id: 1,
        module_name: "Interior Module",
        submodule_id: "Interior",
        submodule_name: "Interior",
        visited_count: 1,
        total_objects: 103,
        visited_object_ids: ["WAP7_INT_INST_KAVACH"],
        visited_objects: [
          {
            object_id: "WAP7_INT_INST_KAVACH",
            equipment_name: "Kavach (TCAS) Display & Unit",
            display_name: "Kavach (TCAS) Display & Unit",
            submodule_id: "Interior",
            visited_at: "2026-12-31T08:41:00.000Z",
          },
        ],
      },
    ],
  };

  const doc = generateAttemptPdfDoc(attemptCatalogOnly);
  const rawPdf = doc.output("arraybuffer");
  const pdfText = new TextDecoder("latin1")
    .decode(rawPdf)
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")");

  assert.ok(pdfText.includes("Kavach (TCAS) Display & Unit"));
  assert.ok(
    !pdfText.includes(
      "Some names are auto-generated from object IDs; catalog not yet synced.",
    ),
    "PDF should omit fallback footnote when catalog names exist for all items",
  );
});

test("generateAttemptPdfDoc includes 'Visited 8 of 20 (40%)' for Attempt #15 without synced catalog", async () => {
  const { generateAttemptPdfDoc } = await import("@/lib/pdfGenerator");
  const attempt15 = {
    id: 15,
    user_id: 7,
    user_email: "dhiren@itarsi.com",
    module_id: 2,
    module_name: "Exterior Module",
    score: 85,
    result: "PASS",
    assessment_result: "PASS",
    attempt_status: "Ended",
    started_at: "2026-12-31T08:30:00.000Z",
    steps: [],
    mistakes: [],
    object_visits: [
      {
        module_id: 2,
        module_name: "Exterior Module",
        submodule_id: "Exterior_Front",
        submodule_name: "Exterior Front",
        visited_count: 8,
        total_objects: null,
        visited_object_ids: [
          "WAP7_EXT_FRONT_CBC",
          "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
          "WAP7_EXT_FRONT_BUFFER",
          "WAP7_EXT_FRONT_HEADLIGHT",
          "WAP7_EXT_FRONT_EAGLE_GUARD",
          "WAP7_EXT_FRONT_LOOK_OUT_GLASS",
          "WAP7_EXT_FRONT_WIPER",
          "WAP7_EXT_FRONT_IV_ELECTRICAL_COUPLER",
        ],
        visited_objects: [],
      },
    ],
  };

  const doc = generateAttemptPdfDoc(attempt15);
  const rawPdf = doc.output("arraybuffer");
  const pdfText = new TextDecoder("latin1")
    .decode(rawPdf)
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")");

  assert.ok(
    pdfText.includes("Visited 8 of 20 (40%)"),
    "PDF should show Visited 8 of 20 (40%)",
  );
});

test("getDisplayObjectVisits applies spec totals, deduplication, Not available fallback, and exceeds flag", () => {
  const mr2Attempt = {
    id: 14,
    user_id: 7,
    user_email: "dhiren@itarsi.com",
    module_id: 5,
    module_name: "Machine Room",
    score: 90,
    result: "PASS",
    assessment_result: "PASS",
    attempt_status: "Ended" as const,
    started_at: "2026-12-31T08:00:00.000Z",
    steps: [],
    mistakes: [],
    object_visits: [
      {
        module_id: 5,
        module_name: "Machine Room",
        submodule_id: "MachineRoom_2",
        visited_count: 11,
        total_objects: null,
        visited_object_ids: [
          "WAP7_MR2_ITEM_1",
          "WAP7_MR2_ITEM_1", // duplicate
          "WAP7_MR2_ITEM_2",
          "WAP7_MR2_ITEM_3",
          "WAP7_MR2_ITEM_4",
          "WAP7_MR2_ITEM_5",
          "WAP7_MR2_ITEM_6",
          "WAP7_MR2_ITEM_7",
          "WAP7_MR2_ITEM_8",
          "WAP7_MR2_ITEM_9",
        ],
        visited_objects: [],
      },
    ],
  };

  const [mr2Row] = getDisplayObjectVisits(mr2Attempt);
  assert.equal(mr2Row.visited_count, 9);
  assert.equal(mr2Row.total_objects, 22);
  assert.equal(mr2Row.percentage, 41);
  assert.equal(mr2Row.is_expected_total, true);
  assert.equal(mr2Row.catalog_synced, false);
  assert.equal(mr2Row.exceeds_expected_total, false);
  assert.equal(formatObjectsVisitedLabel(mr2Row), "Objects visited: 9 / 22");

  // Unknown submodule shows "Not available"
  const unknownSubAttempt = {
    ...mr2Attempt,
    object_visits: [
      {
        module_id: 99,
        module_name: "Custom",
        submodule_id: "Custom_Unknown_Sub",
        visited_count: 2,
        total_objects: null,
        visited_object_ids: ["OBJ_1", "OBJ_2"],
        visited_objects: [],
      },
    ],
  };
  const [unknownRow] = getDisplayObjectVisits(unknownSubAttempt);
  assert.equal(unknownRow.total_objects, null);
  assert.equal(
    formatObjectsVisitedLabel(unknownRow),
    "Objects visited: 2 / Not available",
  );

  // X > Y sets exceeds_expected_total and keeps X visible while clamping % to 100
  const overflowIds = Array.from({ length: 24 }, (_, i) => `WAP7_MR2_X_${i}`);
  const overflowAttempt = {
    ...mr2Attempt,
    object_visits: [
      {
        module_id: 5,
        module_name: "Machine Room",
        submodule_id: "Machine_Room_2",
        visited_count: 24,
        total_objects: null,
        visited_object_ids: overflowIds,
        visited_objects: [],
      },
    ],
  };
  const [overflowRow] = getDisplayObjectVisits(overflowAttempt);
  assert.equal(overflowRow.visited_count, 24);
  assert.equal(overflowRow.total_objects, 22);
  assert.equal(overflowRow.exceeds_expected_total, true);
  assert.equal(overflowRow.percentage, 100);
  assert.equal(
    formatObjectsVisitedLabel(overflowRow),
    "Objects visited: 24 / 22",
  );
});

test("resolveVisitedObjectLabel follows priority (a) Unity object_name > (b) Catalog equipment_name > (c) Fallback, verbatim without rewriting", () => {
  const fullUnityName =
    "WAP-7 Main Reservoir Pressure Switch — RKS / mrb2 (Cab-1 Full Assembly without Truncation or Ellipsis)";

  // (a) Unity object_name wins over catalog equipment_name and skips fallback rewriting
  assert.deepEqual(
    resolveVisitedObjectLabel({
      object_id: "WAP7_INT_INST_KAVACH",
      object_name: fullUnityName,
      equipment_name: "Kavach (TCAS) Display & Unit",
      display_name: "Kavach (TCAS) Display & Unit",
    }),
    { label: fullUnityName, isFallback: false },
  );

  // (b) Catalog equipment_name used verbatim when object_name is missing
  assert.deepEqual(
    resolveVisitedObjectLabel({
      object_id: "WAP7_INT_INST_KAVACH",
      object_name: null,
      equipment_name: "Kavach (TCAS) Display & Unit",
      display_name: "Kavach (TCAS) Display & Unit",
    }),
    { label: "Kavach (TCAS) Display & Unit", isFallback: false },
  );

  // (c) Fallback used only when both Unity object_name and catalog equipment_name are missing
  assert.deepEqual(
    resolveVisitedObjectLabel({
      object_id: "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
      object_name: null,
      equipment_name: null,
      display_name: "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
    }),
    { label: "Coupler Lifting Lever", isFallback: true },
  );
});

test("generateAttemptPdfDoc prints full Unity object_name verbatim without fallback footnote", async () => {
  const { generateAttemptPdfDoc } = await import("@/lib/pdfGenerator");
  const fullName = "Coupler Operating / Lifting Lever Assembly (Front View)";
  const attempt = {
    id: 17,
    user_id: 8,
    user_email: "dhiren@itarsi.com",
    module_id: 2,
    module_name: "Exterior Module",
    score: 92,
    result: "PASS",
    assessment_result: "PASS",
    attempt_status: "Ended" as const,
    started_at: "2026-12-31T09:50:00.000Z",
    steps: [],
    mistakes: [],
    object_visits: [
      {
        module_id: 2,
        module_name: "Exterior Module",
        submodule_id: "Exterior_Front",
        submodule_name: "Exterior Front",
        visited_count: 1,
        total_objects: 20,
        visited_object_ids: ["WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER"],
        visited_objects: [
          {
            object_id: "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
            object_name: fullName,
            equipment_name: null,
            display_name: fullName,
            submodule_id: "Exterior_Front",
            visited_at: "2026-12-31T09:50:10.000Z",
          },
        ],
      },
    ],
  };

  const doc = generateAttemptPdfDoc(attempt);
  const rawPdf = doc.output("arraybuffer");
  const pdfText = new TextDecoder("latin1")
    .decode(rawPdf)
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")");

  assert.ok(pdfText.includes(fullName));
  assert.ok(pdfText.includes("WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER"));
  assert.ok(
    !pdfText.includes(
      "Some names are auto-generated from object IDs; catalog not yet synced.",
    ),
    "Fallback footnote must NOT appear when all names come from Unity or catalog",
  );
});
