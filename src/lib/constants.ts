import { ModuleInfo, UserModulePermissions } from "@/types";

export const MODULE_CATALOG: ModuleInfo[] = [
  {
    id: 1,
    key: "interior_module",
    name: "Interior Module",
    permissionField: "interior_module_allowed",
    // total_objects: undefined, // Optional: fill in once fixed module object count is finalized
    submodules: [
      {
        id: "1-1",
        key: "cab_familiarization",
        name: "Cab Familiarization",
        permissionField: "cab_familiarization_allowed",
      },
    ],
  },
  {
    id: 2,
    key: "exterior_module",
    name: "Exterior Module",
    permissionField: "exterior_module_allowed",
    submodules: [
      {
        id: "2-1",
        key: "exterior_top_view",
        name: "Top View",
        permissionField: "exterior_top_view_allowed",
      },
      {
        id: "2-2",
        key: "exterior_right_view",
        name: "Right View",
        permissionField: "exterior_right_view_allowed",
      },
      {
        id: "2-3",
        key: "exterior_front_view",
        name: "Front View",
        permissionField: "exterior_front_view_allowed",
      },
      {
        id: "2-4",
        key: "exterior_under_frame_view",
        name: "Under Frame (Bottom View)",
        permissionField: "exterior_under_frame_view_allowed",
      },
    ],
  },
  {
    id: 3,
    key: "starting_procedure",
    name: "Starting Procedure",
    permissionField: "starting_procedure_allowed",
    submodules: [
      {
        id: "3-1",
        key: "starting_procedure_mode",
        name: "Starting Procedure",
        permissionField: "starting_procedure_mode_allowed",
      },
    ],
  },
  {
    id: 4,
    key: "node_information",
    name: "Node Information",
    permissionField: "node_information_allowed",
    submodules: [
      {
        id: "4-1",
        key: "node_animation_mode",
        name: "Node Animation Mode",
        permissionField: "node_animation_mode_allowed",
      },
    ],
  },
  {
    id: 5,
    key: "machine_room",
    name: "Machine Room",
    permissionField: "machine_room_allowed",
    submodules: [
      {
        id: "5-1",
        key: "machine_room_1",
        name: "Machine Room 1",
        permissionField: "machine_room_1_allowed",
      },
      {
        id: "5-2",
        key: "machine_room_2",
        name: "Machine Room 2",
        permissionField: "machine_room_2_allowed",
      },
    ],
  },
];

export const MODULE_ID_TO_NAME: Record<number, string> = Object.fromEntries(
  MODULE_CATALOG.map((m) => [m.id, m.name]),
);

export const ALL_MODULE_PERMISSION_FIELDS: Array<keyof UserModulePermissions> =
  MODULE_CATALOG.flatMap((m) => [
    m.permissionField,
    ...m.submodules.map((s) => s.permissionField),
  ]);

export function getModuleTotalObjects(moduleId: number): number | null {
  const mod = MODULE_CATALOG.find((m) => m.id === moduleId);
  return typeof mod?.total_objects === "number" ? mod.total_objects : null;
}

export interface CanonicalSubmoduleDef {
  module_id: number;
  main_module: string;
  submodule_id: string;
  display_name: string;
  aliases: string[];
}

export const CANONICAL_SUBMODULES: CanonicalSubmoduleDef[] = [
  {
    module_id: 1,
    main_module: "Interior",
    submodule_id: "Interior",
    display_name: "Interior",
    aliases: ["interior", "interior_module", "interior_cab", "cab", "cab_familiarization", "1-1"],
  },
  {
    module_id: 2,
    main_module: "Exterior",
    submodule_id: "Exterior_Top",
    display_name: "Exterior Top",
    aliases: ["exterior_top", "exterior top", "exteriortop", "top", "top_view", "top view", "topview", "exterior_top_view", "2-1"],
  },
  {
    module_id: 2,
    main_module: "Exterior",
    submodule_id: "Exterior_Right",
    display_name: "Exterior Right",
    aliases: ["exterior_right", "exterior right", "exteriorright", "right", "right_view", "right view", "rightview", "exterior_right_view", "2-2"],
  },
  {
    module_id: 2,
    main_module: "Exterior",
    submodule_id: "Exterior_Front",
    display_name: "Exterior Front",
    aliases: ["exterior_front", "exterior front", "exteriorfront", "front", "front_view", "front view", "frontview", "exterior_front_view", "2-3"],
  },
  {
    module_id: 2,
    main_module: "Exterior",
    submodule_id: "Exterior_Under_Frame",
    display_name: "Exterior Under Frame",
    aliases: [
      "exterior_under_frame",
      "exterior under frame",
      "exterior under frame (bottom view)",
      "exterior_underframe",
      "exteriorunderframe",
      "exterior_under_frame_bottom",
      "underframe",
      "under_frame",
      "under frame",
      "under frame (bottom view)",
      "bottom",
      "bottom_view",
      "bottom view",
      "bottomview",
      "exterior_under_frame_view",
      "2-4",
    ],
  },
  {
    module_id: 3,
    main_module: "Starting Procedure",
    submodule_id: "Starting_Procedure",
    display_name: "Starting Procedure",
    aliases: ["starting_procedure", "starting procedure", "startingprocedure", "starting", "starting_procedure_mode", "3-1"],
  },
  {
    module_id: 4,
    main_module: "Node Information",
    submodule_id: "Node_Information",
    display_name: "Node Information",
    aliases: ["node_information", "node information", "nodeinformation", "node", "node_animation_mode", "4-1"],
  },
  {
    module_id: 5,
    main_module: "Machine Room",
    submodule_id: "Machine_Room_1",
    display_name: "Machine Room 1",
    aliases: ["machine_room_1", "machine room 1", "machine_room1", "machineroom_1", "machineroom1", "mr1", "5-1"],
  },
  {
    module_id: 5,
    main_module: "Machine Room",
    submodule_id: "Machine_Room_2",
    display_name: "Machine Room 2",
    aliases: ["machine_room_2", "machine room 2", "machine_room2", "machineroom_2", "machineroom2", "mr2", "5-2"],
  },
];

export const MAIN_MODULE_NAMES: Record<number, string> = {
  1: "Interior",
  2: "Exterior",
  3: "Starting Procedure",
  4: "Node Information",
  5: "Machine Room",
};

export function getDefaultSubmoduleForModule(moduleId: number): string | null {
  if (moduleId === 1) return "Interior";
  if (moduleId === 3) return "Starting_Procedure";
  if (moduleId === 4) return "Node_Information";
  return null;
}

export function resolveCanonicalSubmodule(
  rawSubmodule?: string | null,
  moduleId?: number | null,
): CanonicalSubmoduleDef | null {
  if (!rawSubmodule || typeof rawSubmodule !== "string") return null;
  const trimmed = rawSubmodule.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const normUnderscore = lower.replace(/[\s-]+/g, "_");
  const normCompact = lower.replace(/[^a-z0-9]/g, "");

  for (const def of CANONICAL_SUBMODULES) {
    if (moduleId && def.module_id !== moduleId) continue;
    if (
      def.submodule_id.toLowerCase() === lower ||
      def.submodule_id.toLowerCase() === normUnderscore ||
      def.submodule_id.toLowerCase().replace(/[^a-z0-9]/g, "") === normCompact ||
      def.display_name.toLowerCase() === lower ||
      def.aliases.some(
        (a) =>
          a === lower ||
          a.replace(/[\s-]+/g, "_") === normUnderscore ||
          a.replace(/[^a-z0-9]/g, "") === normCompact,
      )
    ) {
      return def;
    }
  }
  return null;
}

export function validateAndNormalizeCatalogSubmodule(
  rawSubmodule?: string | null,
  explicitModuleId?: number | null,
  rawMainModule?: string | null,
):
  | {
      ok: true;
      canonical: CanonicalSubmoduleDef;
    }
  | {
      ok: false;
      error: string;
    } {
  const cleanSub = typeof rawSubmodule === "string" ? rawSubmodule.trim() : "";
  if (!cleanSub) {
    return { ok: false, error: "submodule_id (or sub_module_id) is required" };
  }

  const canonicalAnyMod = resolveCanonicalSubmodule(cleanSub);
  if (!canonicalAnyMod) {
    return {
      ok: false,
      error: `Unknown submodule "${cleanSub}". Allowed submodules: ${CANONICAL_SUBMODULES.map((c) => c.submodule_id).join(", ")}`,
    };
  }

  if (
    typeof explicitModuleId === "number" &&
    explicitModuleId !== canonicalAnyMod.module_id
  ) {
    return {
      ok: false,
      error: `Conflicting module_id (${explicitModuleId}) for submodule "${cleanSub}" (belongs to module_id=${canonicalAnyMod.module_id} "${canonicalAnyMod.main_module}")`,
    };
  }

  const cleanMain = typeof rawMainModule === "string" ? rawMainModule.trim() : "";
  if (cleanMain) {
    const resolvedByMain = resolveModuleFromCatalog(null, cleanMain);
    const mainMatchesCanonical =
      resolvedByMain?.id === canonicalAnyMod.module_id ||
      cleanMain.toLowerCase() === canonicalAnyMod.main_module.toLowerCase();
    if (!mainMatchesCanonical) {
      return {
        ok: false,
        error: `Conflicting main_module/module_name "${cleanMain}" for submodule "${cleanSub}" (belongs to "${canonicalAnyMod.main_module}")`,
      };
    }
  }

  return { ok: true, canonical: canonicalAnyMod };
}

export function normalizeSubmoduleId(
  rawSubmodule?: string | null,
  moduleId?: number | null,
): string | null {
  const canonical = resolveCanonicalSubmodule(rawSubmodule, moduleId);
  if (canonical) return canonical.submodule_id;
  if (!rawSubmodule || typeof rawSubmodule !== "string") return null;
  const trimmed = rawSubmodule.trim();
  if (!trimmed) return null;
  return trimmed.replace(/\s+/g, "_");
}

export function getSubmoduleDisplayName(submoduleId?: string | null): string | null {
  if (!submoduleId) return null;
  const found = CANONICAL_SUBMODULES.find(
    (s) => s.submodule_id.toLowerCase() === submoduleId.trim().toLowerCase(),
  );
  return found ? found.display_name : submoduleId.replace(/_/g, " ");
}

export const VERIFIED_SEED_EQUIPMENT: Array<{
  object_id: string;
  equipment_name: string;
  module_id: number;
  main_module: string;
  submodule_id: string;
}> = [
  {
    object_id: "WAP7_INT_ENV_FAN_LEFT",
    equipment_name: "Loco Pilot Crew Fan",
    module_id: 1,
    main_module: "Interior",
    submodule_id: "Interior",
  },
  {
    object_id: "WAP7_INT_INST_KAVACH",
    equipment_name: "Kavach (TCAS) Display & Unit",
    module_id: 1,
    main_module: "Interior",
    submodule_id: "Interior",
  },
  {
    object_id: "WAP7_INT_INST_TELPRO",
    equipment_name: "Speed Recorder & Indicator (SPM)",
    module_id: 1,
    main_module: "Interior",
    submodule_id: "Interior",
  },
  {
    object_id: "WAP7_INT_C_ZLI",
    equipment_name: "Switch for Instrument light (ZLI)",
    module_id: 1,
    main_module: "Interior",
    submodule_id: "Interior",
  },
];

export function resolveModuleFromCatalog(
  moduleId?: number | null,
  moduleNameOrKey?: string | null,
): ModuleInfo | null {
  if (typeof moduleId === "number" && Number.isInteger(moduleId) && moduleId > 0) {
    return MODULE_CATALOG.find((m) => m.id === moduleId) ?? null;
  }
  if (moduleNameOrKey && typeof moduleNameOrKey === "string") {
    const clean = moduleNameOrKey.trim().toLowerCase();
    if (!clean) return null;
    return (
      MODULE_CATALOG.find(
        (m) =>
          m.key.toLowerCase() === clean ||
          m.name.toLowerCase() === clean ||
          m.key.replace(/_/g, "-") === clean ||
          m.name.toLowerCase().includes(clean) ||
          clean.includes(m.name.toLowerCase()),
      ) ?? null
    );
  }
  return null;
}

export function buildPermissionsMap(enabled: boolean): UserModulePermissions {
  const perms: UserModulePermissions = {};
  for (const field of ALL_MODULE_PERMISSION_FIELDS) {
    perms[field] = enabled;
  }
  return perms;
}
