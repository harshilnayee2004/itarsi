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
