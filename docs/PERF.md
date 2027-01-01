# Itarsi VR Performance & Reliability Report

> **Target:** `https://itarsi-vr-testing.vercel.app` (Next.js App Router on Vercel + Neon/Cloud PostgreSQL)  
> **Scope:** Admin (`/admin/*`) and Crew (`/user/*`) panels + supporting API routes and DB layer

---

## 1. Step 1: Production Data Integrity Check (Read-Only)

Direct `DATABASE_URL` credentials for the Vercel deployment are not present locally (only `.env.example` exists in the workspace, and the local Vercel CLI is logged out). Data counts below were verified **read-only** via authenticated admin API calls against `https://itarsi-vr-testing.vercel.app`:

| Table / Resource | Row Count | Notes |
| --- | ---: | --- |
| `users` | 7 | IDs `1, 2, 3, 4, 5, 6, 8` (`admin@gmail.com`, `user@gmail.com`, `admin@miplsolns.com`, `john.trainee@gmail.com`, `sarah.engineer@gmail.com`, `alex.fieldtech@gmail.com`, `dhiren@itarsi.com`) |
| `attempts` | 20 | IDs `#1, #3–#21` (no data loss) |
| `object_visits` | 102 | Sum across all 20 attempts |
| `module_session_entries` | 13 | Recorded VR module session entries |
| `equipment_catalog` | 24 | 4 verified seed entries + Unity-captured names |
| `questions` | 0 | No questionnaire questions configured on testing DB |
| `questionnaire_results` | 0 | No questionnaire submissions on testing DB |

**Result:** **Zero data loss.** All users, attempts, object visits, module sessions, and catalog items are present in the production PostgreSQL database. Empty states (`0` / `No users registered` / `No attempts recorded`) in the UI were caused by loading-state flashes and intermittent `500` cold-start/timeout errors, not missing data.

---

## 2. Region Alignment Analysis (Vercel Functions vs DB)

Observed response header from `https://itarsi-vr-testing.vercel.app`:
- `x-vercel-id: bom1::iad1::...`
  - **Edge POP:** `bom1` (Mumbai, closest to client)
  - **Serverless Function Region:** `iad1` (US East, Virginia)
- **Empirical Function-to-DB RTT Calculation:**
  - Unauthenticated `GET /api/attempts/object-visits?attempt_id=21` (`401`, **0 DB queries**, 51 B): **238 ms** (India -> `bom1` -> `iad1` + TLS/HTTP round-trip).
  - Unauthenticated `GET /api/auth/me` (`401`, **0 DB queries**, 35 B): **245 ms**.
  - Warm `GET /api/attempts` (**6 sequential SQL queries**, 58,962 B JSON): **241–271 ms** (`avg 259 ms`).
  - Difference (`259 ms - 242 ms` = **~17 ms** for 6 sequential SQL queries -> **~2.8 ms/query**).

**Conclusion:** The production PostgreSQL instance is co-located in **`us-east-1` (`iad1`)** alongside the Vercel serverless functions. Moving Vercel functions to `bom1` without moving the DB would add ~200 ms *per SQL query* (turning 6 queries into >1,200 ms). `vercel.json` explicitly pins `"regions": ["iad1"]` to preserve ~3 ms function-to-DB RTT while optimizing payload size, pooling, parallel queries, and client waterfalls to minimize round-trips from `bom1`.

---

## 3. Step 2: Baseline Measurements ("Before")

### 3A. API Timings (3 Runs Each via Live HTTP from Mumbai Client -> `bom1::iad1`)

#### Cold / Intermittent Timeout Burst (First Probe Window)
During the first probe window, Neon cold-start + heavy startup DDL caused 5s `connectionTimeoutMillis` failures that **poisoned `PostgresAdapter.initPromise` permanently inside warm Lambdas**:
- `POST /api/auth/login` (cold): `500` in **639 ms** (`Connection terminated due to connection timeout`)
- Warm poisoned Lambdas returned `500` immediately (~**228–254 ms** client RTT; `32–81 ms` server execution) on `/api/users`, `/api/attempts`, `/api/attempts/1`, `/api/questions`, `/api/questionnaire/results`.

#### Warm Working Lambda Window (Admin: `admin@gmail.com`)

| Endpoint | Statuses | Run 1 | Run 2 | Run 3 | Avg | Payload | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `POST /api/auth/login` | `200` | 967 ms | — | — | 967 ms | JSON | bcrypt + DB update |
| `GET /api/auth/me` | `200, 200, 200` | 260 ms | 260 ms | 254 ms | 258 ms | 649 B | Uncached DB `getUserById` every call |
| `GET /api/users` | `200, 200, 200` | 242 ms | 249 ms | 231 ms | 241 ms | 4,899 B | Unpaginated + **leaks bcrypt `password` hashes** |
| `GET /api/attempts` | `200, 200, 200` | 271 ms | 241 ms | 266 ms | 259 ms | **58,962 B** | Unpaginated + write sweep + 6 sequential queries |
| `GET /api/attempts/21` | `200, 200, 200` | 283 ms | 260 ms | 255 ms | 266 ms | 3,924 B | 4 sequential queries |
| `GET /api/attempts/module-sessions?attempt_id=21` | `200, 200, 200` | 246 ms | 256 ms | 251 ms | 251 ms | 607 B | Uncached auth DB lookup + session query |
| `GET /api/attempts/object-visits?attempt_id=21` | `200, 200, 200` | 252 ms | 250 ms | 271 ms | 258 ms | 9,119 B | Uncached auth + full `equipment_catalog` read |
| `GET /api/equipment-catalog` | `200, 200, 200` | 241 ms | 262 ms | 262 ms | 255 ms | 6,280 B | Uncached auth + full table scans |
| `GET /api/questions?include_inactive=true&include_answer=true` | `200, 200, 200` | 235 ms | 247 ms | 233 ms | 238 ms | 26 B | `total: 0` |
| `GET /api/questionnaire/results` | `200, 200, 200` | 233 ms | 232 ms | 228 ms | 231 ms | 24 B | `total: 0` |

#### Warm Working Lambda Window (Crew: `user@gmail.com`)

| Endpoint | Statuses | Run 1 | Run 2 | Run 3 | Avg | Payload | Notes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `POST /api/auth/login` | `200` | 608 ms | — | — | 608 ms | JSON | Crew login |
| `GET /api/auth/me` | `200, 200, 200` | 246 ms | 233 ms | 249 ms | 243 ms | 647 B | — |
| `GET /api/users` | `200, 200, 200` | 251 ms | 243 ms | 235 ms | 243 ms | 4,899 B | **Called needlessly by Crew panel!** |
| `GET /api/attempts` | `200, 200, 200` | 247 ms | 271 ms | 248 ms | 255 ms | **58,962 B** | **Downloads ALL users' attempts for Crew!** |
| `GET /api/questionnaire/results?user_id=2` | `200, 200, 200` | 241 ms | 301 ms | 272 ms | 271 ms | 24 B | Waterfall after `auth/me` on `/user/dashboard` |
| `GET /api/questions` | `200, 200, 200` | 238 ms | 294 ms | 283 ms | 272 ms | 26 B | — |
| `GET /api/attempts/1` | `200, 200, 200` | 264 ms | 265 ms | 247 ms | 259 ms | 1,166 B | — |
| `GET /api/attempts/module-sessions?attempt_id=1` | `200, 200, 200` | 246 ms | 280 ms | 244 ms | 257 ms | 54 B | — |
| `GET /api/attempts/object-visits?attempt_id=1` | `200, 200, 200` | 252 ms | 252 ms | 253 ms | 252 ms | 201 B | — |

### 3B. Browser Page Load & UI Flash Profiling (Headless Chrome CDP)

| Page | Navigation TTFB | DOMContentLoaded | Full Load (`loadEventEnd`) | Data Ready Time | Observed Empty Flash / Errors |
| --- | ---: | ---: | ---: | ---: | --- |
| `/login` (unauthenticated) | 45 ms | 748 ms | 999 ms | 469 ms | Fires `/api/users` (`500`), `/api/attempts` (`200`), `/api/auth/me` (**`401`** console error!) |
| `/admin/dashboard` | 35 ms | 72 ms | 252 ms | — | Renders `Total Attempts = 0`, `Registered Users = 0`, `"No attempts recorded."` immediately before data arrives |
| `/admin/users` | 43 ms | 134 ms | 319 ms | Failed (`500`) | Flashed `"No users registered."` & `"0 total"` at 262 ms, 1462 ms, 2177 ms; `/api/users` returned `500` (819 ms) with no Retry UI |
| `/admin/attempts` | 21 ms | 106 ms | 189 ms | 705 ms | Flashed `"No attempts recorded."` & `"0 total"` at 209 ms while loading; `/api/users` returned `500` |
| `/admin/questionnaire` | 19 ms | 47 ms | 986 ms | 1,258 ms | Flashed `"0 total"` (`138–472 ms`); `/api/questions` & `/api/attempts` failed `500` (`~1000 ms`) with no Retry UI |
| `/user/dashboard` | 30 ms | 76 ms | 270 ms | Failed (`500`) | Flashed `Total Attempts = 0` & `"No attempts recorded yet."` at 491 ms, 1087 ms, 1209 ms; `/api/attempts` & `/api/auth/me` returned `500` |

Note on User Panel structure: Only `/user/dashboard` exists in the codebase under `src/app/user/`; attempts history, object exploration, module time tracking, and VR questionnaire scores are all rendered on `/user/dashboard` + `AttemptDetailsModal`.

---

## 4. Root Causes Identified

1. **Poisoned `initPromise` + Heavy Cold-Start DDL in `PostgresAdapter`:**
   - `PostgresAdapter.init()` cached `this.initPromise = this.initSchema()` permanently without clearing it on error. Any single Neon cold-wake timeout (`5000 ms` `connectionTimeoutMillis`) permanently bricked every subsequent request in that Lambda instance, returning `500 Connection terminated due to connection timeout` in ~32–81 ms.
   - `initSchema()` executed ~35 sequential `CREATE TABLE`, `ALTER TABLE ADD COLUMN IF NOT EXISTS`, `CREATE INDEX`, `normalizeLegacySubmoduleRows`, and seed statements on every serverless cold start.
2. **Database Connection Management & Missing Indexes:**
   - `Pool` was instantiated per adapter without a shared global `global._pgPools` registry or `allowExitOnIdle: true` / serverless-tuned timeout (`15000 ms`).
   - Missing indexes on `attempts(user_id)`, `attempts(started_at)`, `object_visits(attempt_id)`, `module_session_entries(attempt_id)`, `users(email)` / `LOWER(email)`, and `questionnaire_results(user_id, submitted_at)`.
3. **Read-Path Bottlenecks & Unpaginated Payloads:**
   - `GET /api/attempts` executed a write sweep (`endStaleHeartbeatAttempts()`) on every read, then ran 5 more sequential queries transferring all attempts, all `object_visits`, all `module_session_entries`, and full `steps` JSON (59 KB for just 20 attempts).
   - `GET /api/users` ran unpaginated `SELECT *` including bcrypt `password` hashes.
   - Both `/admin/*` and `/user/dashboard` mounted `AppStoreProvider`, which fetched ALL users and ALL attempts (even on `/login` and `/user/dashboard`!).
4. **401s & Unprotected App Routes:**
   - No Next.js Edge/Proxy guard (`src/proxy.ts`) protected `/admin/*` or `/user/*`; `GET /api/attempts` & `GET /api/users` responded `200` without session cookies while `AttemptDetailsModal` (`object-visits`, `module-sessions`) & `equipment-catalog` required `auth_session` cookies, causing immediate `401` failures on unauthenticated/expired sessions.
   - `GET /api/auth/me` returned `401` on `/login` mount; `authSession.ts` queried `users` on every authenticated API request without short-lived caching.
5. **Missing Loading Skeletons & Error/Retry UI:**
   - `admin/users`, `admin/dashboard`, `admin/attempts`, `admin/questionnaire` (Tab 2), and `user/dashboard` (post-hydration) did not gate empty states on `loading === false && !error`, causing instant `"0"` / `"No users registered"` / `"No attempts recorded"` flashes while fetching or permanent fake empty states on HTTP `500`.

---

## 5. Optimizations Applied

- **One-time Schema Migration Guard (`PostgresAdapter` & `SqliteAdapter`) + `scripts/migrate.ts`:**
  - Added `schema_metadata` (`schema_version`) fast-path + process-global `_pgSchemaReady` flag so warm and already-migrated cold Lambdas execute zero redundant DDL; never caches rejected `initPromise`.
- **Global Serverless Connection Pooling + Indexes:**
  - Shared `global._pgPools` singleton (`max: 5`, `allowExitOnIdle: true`, `connectionTimeoutMillis: 15000`, `idleTimeoutMillis: 15000`) + all required indexes in Postgres, SQLite, and `scripts/migrate.ts`.
- **Server-Side Pagination, Slim Lists, Batched SQL Stats & Password Sanitization:**
  - Added `getDashboardStats()`, `getUsersPaginated({ page, limit, search })`, and `getAttemptsPaginated({ page, limit, userId, slim })` with SQL `COUNT(*)` / `GROUP BY` stats and `ANY($1::int[])` batched telemetry loading (`Promise.all`).
  - Stripped bcrypt `password` from list/get user API responses.
  - Throttled stale-heartbeat sweep on read paths cleanly instead of running write sweeps on every read.
- **Zero-401 Auth & Waterfalls Eliminated:**
  - Added `src/proxy.ts` (Next.js 16 Edge/Proxy cookie check on `/admin/*` and `/user/*` with zero DB hit).
  - Added 30s TTL in-memory user cache in `src/lib/authSession.ts` (invalidated on user updates/deletes).
  - Scoped `AppStoreProvider` fetches by route/role (`/login` makes zero `/api/users`, `/api/attempts`, or `401` calls; `/user/dashboard` fetches only crew stats + own attempts + questionnaire results in `Promise.all` and never calls `/api/users`).
  - Added `credentials: "include"` on frontend fetches and clean error + `Retry` states plus loading skeletons on every Admin and User page.

---

## 6. Verification Measurements ("After" — Local Production Build + Throwaway SQLite DB)

> Measured against `npx next start` (`NODE_ENV=production`) backed by a throwaway SQLite database migrated with `scripts/migrate.ts` (25 users, 24 attempts with object visits & module sessions, 1 question, 1 questionnaire result). Wait for live Vercel redeploy after push for production Neon Postgres comparison.

### 6A. Local Production API Timings (3 Warm Runs Each)

| Role | Endpoint | Run 1 | Run 2 | Run 3 | Avg | Payload | Statuses |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Admin | `GET /api/auth/me` | 37.1 ms | 16.9 ms | 10.5 ms | 21.5 ms | 649 B | `200, 200, 200` |
| Admin | `GET /api/dashboard?recent_limit=5` | 24.2 ms | 12.5 ms | 10.2 ms | 15.6 ms | 4,527 B | `200, 200, 200` |
| Admin | `GET /api/users?page=1&limit=20` | 20.0 ms | 10.1 ms | 8.4 ms | 12.8 ms | 12,459 B | `200, 200, 200` |
| Admin | `GET /api/attempts?page=1&limit=20&slim=1` | 13.4 ms | 8.7 ms | 7.0 ms | 9.7 ms | 12,562 B | `200, 200, 200` |
| Admin | `GET /api/attempts/24` | 19.4 ms | 7.5 ms | 7.9 ms | 11.6 ms | 1,780 B | `200, 200, 200` |
| Admin | `GET /api/attempts/module-sessions?attempt_id=24` | 14.3 ms | 8.4 ms | 6.8 ms | 9.8 ms | 571 B | `200, 200, 200` |
| Admin | `GET /api/attempts/object-visits?attempt_id=24` | 14.8 ms | 8.1 ms | 7.8 ms | 10.2 ms | 1,931 B | `200, 200, 200` |
| Admin | `GET /api/equipment-catalog` | 11.8 ms | 5.2 ms | 5.9 ms | 7.6 ms | 1,543 B | `200, 200, 200` |
| Admin | `GET /api/questions?include_inactive=true&include_answer=true` | 12.5 ms | 6.1 ms | 4.8 ms | 7.8 ms | 512 B | `200, 200, 200` |
| Admin | `GET /api/questionnaire/results` | 11.2 ms | 5.2 ms | 5.8 ms | 7.4 ms | 261 B | `200, 200, 200` |
| Crew | `GET /api/dashboard?user_id=2&recent_limit=20&include_telemetry=true` | 9.2 ms | 9.5 ms | 8.6 ms | 9.1 ms | 24,626 B | `200, 200, 200` |
| Crew | `GET /api/questionnaire/results?user_id=2` | 5.6 ms | 4.8 ms | 5.2 ms | 5.2 ms | 261 B | `200, 200, 200` |
| Crew | `GET /api/attempts/24` | 7.3 ms | 6.4 ms | 6.9 ms | 6.9 ms | 1,780 B | `200, 200, 200` |
| Crew | `GET /api/attempts/module-sessions?attempt_id=24` | 6.6 ms | 6.5 ms | 7.0 ms | 6.7 ms | 571 B | `200, 200, 200` |
| Crew | `GET /api/attempts/object-visits?attempt_id=24` | 7.1 ms | 6.8 ms | 7.7 ms | 7.2 ms | 1,931 B | `200, 200, 200` |

### 6B. Local Headless Chrome Page Load & UI State Verification

| Page | Navigation TTFB | DOMContentLoaded | Full Load (`loadEventEnd`) | Data Ready Time | Empty/Zero Flash | 401/500 & Console Errors |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| `/login` (unauthenticated) | 23 ms | 444 ms | 653 ms | 793 ms | 0 flashes | 0 API calls, 0 errors |
| `/admin/dashboard` | 30 ms | 162 ms | 180 ms | 457 ms | 0 flashes | 0 errors |
| `/admin/users` (20/page) | 12 ms | 68 ms | 68 ms | 263 ms | 0 flashes | 0 errors |
| `/admin/attempts` (20/page) | 9 ms | 29 ms | 68 ms | 427 ms | 0 flashes | 0 errors |
| `/admin/attempts` -> Modal | — | — | — | < 200 ms | — | `object-visits` & `module-sessions` `200 OK`, 0 401s |
| `/admin/questionnaire` | 9 ms | 33 ms | 90 ms | 558 ms | 0 flashes | 0 errors |
| `/user/dashboard` | 13 ms | 67 ms | 92 ms | 161 ms | 0 flashes | 0 errors (and 0 calls to `/api/users`) |

Additional UI & Edge Proxy checks verified in browser + tests:
- Simulated HTTP `500` on `/api/users`: renders `"Simulated DB error"` banner with `"Retry"` button (never `"No users registered"`), and clicking `"Retry"` recovers the full 25-user table cleanly.
- Unauthenticated direct requests to `/admin/*` or `/user/*`: intercepted at Edge by `src/proxy.ts` (`307 -> /login`) with zero DB hit and zero background `401` fetches.
- Existing VR endpoints (`POST /api/attempts/start`, `heartbeat`, `object-visits`, `module-sessions`, `submit`) verified end-to-end.

