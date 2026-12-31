# Equipment Name & Submodule Totals Decisions

## 1. Unity Ingest Investigation (Routes & Live Stored Rows)

**Inspected endpoints:**
- `POST /api/attempts/object-visits` (`src/app/api/attempts/object-visits/route.ts`)
- `POST /api/attempts/module-sessions` (`src/app/api/attempts/module-sessions/route.ts`)
- `POST /api/attempts/submit` & `POST /api/attempts` (`src/lib/attemptLifecycle.ts`)
- `POST /api/equipment-catalog/sync` (`src/app/api/equipment-catalog/sync/route.ts`, `src/lib/catalogImport.ts`)

**Inspected live stored rows (`https://itarsi-vr-testing.vercel.app/api/attempts`):**
- Checked attempts `#1`–`#16`, including `#14` (`Machine Room`), `#15` (`Exterior Module`), and `#16` (`Interior Module`, `2026-12-31T09:45:29.396Z`).
- Example from stored Attempt `#15` (`dhiren@itarsi.com`, `Exterior_Front`):
  ```json
  {
    "object_id": "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
    "equipment_name": null,
    "display_name": "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
    "submodule_id": "Exterior_Front",
    "visited_at": "2026-12-31T09:09:25.875Z"
  }
  ```
- Example from stored Attempt `#16` (`dhiren@itarsi.com`, `Interior`):
  ```json
  {
    "object_id": "WAP7_INT_LOCO_SEAT",
    "equipment_name": null,
    "display_name": "WAP7_INT_LOCO_SEAT",
    "submodule_id": "Interior",
    "visited_at": "2026-12-31T09:45:52.041Z"
  }
  ```
- On `attempts/submit`, `raw_data` holds only attempt metadata (`user_id`, `module_id`, `module_name`, `score`, `result`, `summary`, `mistakes`) with no object arrays; VR object clicks are ingested solely via `POST /api/attempts/object-visits`.
- **Root cause:** `POST /api/attempts/object-visits` previously only parsed `object_id` (`objectId`), `module_id` (`moduleId` / `module_name`), `submodule_id` (`submoduleId` / `sub_module`), `attempt_id`, `user_id` / `user_email`, and `visited_at`, and the `object_visits` table had no column to store an incoming object name.

---

## 2. Canonical Object Visit Payload Shape & Name Field Extraction

`POST /api/attempts/object-visits` now extracts and preserves the full verbatim equipment name from any of Unity's name fields (top-level, nested under `object`, or per element inside `items` / `visited_objects` / `objects` / `visits`), while remaining backward-compatible with old payloads without a name:

- **ID aliases:** `object_id`, `objectId`, `equipment_id`, `equipmentId`, `id`
- **Name aliases (in priority order):** `object_name`, `objectName`, `equipment_name`, `equipmentName`, `display_name`, `displayName`, `name`, `label`, `title` (ignoring any value identical to the raw `object_id`)

**Example request payload (`POST /api/attempts/object-visits`):**
```json
{
  "attempt_id": 15,
  "module_id": 2,
  "submodule_id": "Exterior_Front",
  "object_id": "WAP7_EXT_FRONT_COUPLER_LIFTING_LEVER",
  "object_name": "Coupler Operating / Lifting Lever Assembly (Front)",
  "visited_at": "2026-12-31T09:09:25.875Z"
}
```

*(Consistency note: `POST /api/equipment-catalog/sync` and Postman documentation already use `equipment_name` / `display_name` with `object_id` / `equipment_id`.)*

---

## 3. Storage & Catalog Upsert Policy

- `object_visits.object_name` (nullable `TEXT`) stores the exact trimmed name sent by Unity for that click alongside `object_id`. Duplicate clicks backfill `object_name` only if previously empty.
- When `object_name` is non-empty, `recordObjectVisit` also inserts or backfills `equipment_catalog.equipment_name` for that `object_id` (using normalized `submodule_id`) **only when no catalog row exists or its `equipment_name` is empty/null** — never overwriting an admin-uploaded catalog name.

---

## 4. Display Name Priority

All UI chips ([`ObjectVisitsSummary.tsx`](../src/components/attempts/ObjectVisitsSummary.tsx)), trainee dashboard ([`src/app/user/dashboard/page.tsx`](../src/app/user/dashboard/page.tsx)), and PDF tables ([`pdfGenerator.ts`](../src/lib/pdfGenerator.ts)) resolve labels via `resolveVisitedObjectLabel` in strict priority order:

1. **Unity visit name (`item.object_name`)** — displayed verbatim (no truncation, ellipsis, case changes, or acronym rewriting).
2. **Catalog name (`item.equipment_name`)** — displayed verbatim.
3. **Auto-generated fallback (`getEquipmentLabel(item.object_id)`)** — used only when both (a) and (b) are absent; styled subtly (italic + dotted underline in the modal; italic + footnote in the PDF).

---

## 5. Submodule Counts & Totals

- If the API returns a positive numeric `total_objects` for a submodule (for example from a completely synced catalog or API-supplied submodule total), the UI and PDF prefer the API total.
- When the API returns `total_objects: null` (catalog not yet completely synced for that submodule), the UI and PDF fall back to the official expected spec totals defined in [`src/lib/submoduleTotals.ts`](../src/lib/submoduleTotals.ts) (`Exterior_Front: 20`, `Machine_Room_2: 22`, `Interior: 103`, etc.).
