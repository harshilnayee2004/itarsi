# Unity Equipment Catalog Sync Guide (Itarsi VR WAP-7 Simulator)

Trainees log into the VR simulator with `role = crew`. For security, `POST /api/equipment-catalog/sync` requires **administrator-level authorization** (`403 Forbidden` for crew tokens), while `GET /api/equipment-catalog` is open read-only to both `crew` and `admin`.

---

## Step 1: Export Catalog JSON / CSV from Unity

Export all eligible and historical items from `ModuleCompletionConfigSet.asset` as JSON (or CSV).

### Recommended JSON Format
```json
{
  "catalog_version": "wap7-asset-2026-12-31",
  "replace_missing_as_ineligible": true,
  "is_complete_sync": true,
  "items": [
    {
      "equipment_id": "WAP7_INT_ENV_FAN_LEFT",
      "display_name": "Loco Pilot Crew Fan",
      "module_id": 1,
      "module_name": "Interior",
      "sub_module_id": "Interior",
      "sub_module_name": "Interior",
      "is_eligible": true
    },
    {
      "equipment_id": "WAP7_MR2_ITEM_01",
      "display_name": "Rectifier Block 2",
      "module_name": "Machine Room",
      "sub_module_id": "MachineRoom_2",
      "sub_module_name": "Machine Room 2",
      "is_eligible": true
    }
  ]
}
```

### Accepted Field Aliases & Priority
- `object_id` (priority) or `equipment_id`
- `equipment_name` (priority) or `display_name`
- `submodule_id` (priority), `sub_module_id`, or `sub_module`
- `main_module` (priority) or `module_name`
- `sub_module_name` (stored for display metadata)
- `is_eligible` (boolean; omitted defaults to `true`)

### Canonical `submodule_id` Values (Unknown Submodules Are Rejected with HTTP `400`)
- Module `1` (`Interior`): `Interior`
- Module `2` (`Exterior`): `Exterior_Top`, `Exterior_Right`, `Exterior_Front`, `Exterior_Under_Frame`
- Module `3` (`Starting Procedure`): `Starting_Procedure`
- Module `4` (`Node Information`): `Node_Information`
- Module `5` (`Machine Room`): `Machine_Room_1`, `Machine_Room_2`

Unity spellings like `MachineRoom_1`, `MachineRoom_2`, `Exterior Front`, etc. normalize cleanly to the canonical IDs above. Unknown or conflicting submodules are rejected without mutating the database.

---

## Step 2: Sync Using Either Option

### Option A — Admin Panel Upload (Recommended for Manual Asset Releases)
1. Log in as an **Admin** and open `/admin/equipment-catalog` (**Equipment Catalog** in the Admin sidebar).
2. Upload the exported `.json` or `.csv` file (or paste JSON).
3. Review the pre-sync preview (`total items`, per-module & per-submodule `eligible / total`, missing names, duplicate IDs, and any submodule validation errors).
4. Click **Sync catalog**. Re-running the same export is idempotent (`updated_count = 0`, `unchanged_count = N`).

### Option B — Server-to-Server Export Tool via `X-Catalog-Sync-Key`
1. Configure `CATALOG_SYNC_API_KEY` on the backend environment. *(If unset, this auth path is disabled.)*
2. Have the Unity build/export pipeline send:
   - **Method & URL:** `POST <baseUrl>/api/equipment-catalog/sync`
   - **Headers:**
     - `Content-Type: application/json`
     - `X-Catalog-Sync-Key: <CATALOG_SYNC_API_KEY>`
3. Every sync is recorded in `equipment_catalog_sync_logs` with `source = "sync_key"` (vs `"admin_ui"`). This key authorizes **only** `POST /api/equipment-catalog/sync` and nothing else.

---

## Crew Read-Only Access (`GET /api/equipment-catalog`)
- Crew clients (`role = crew`) can call `GET /api/equipment-catalog` (with `auth_session` cookie or `Authorization: Bearer <token>`) to inspect `items`, `totals_by_submodule`, and `catalog_version`.
