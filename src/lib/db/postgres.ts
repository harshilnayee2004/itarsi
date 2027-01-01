import { Pool, PoolConfig } from "pg";
import {
  User,
  Attempt,
  ObjectVisit,
  AttemptObjectVisitsSummary,
  EquipmentCatalogItem,
  EquipmentCatalogSyncLog,
  SubmoduleCatalogTotal,
  ModuleSessionEntry,
  ModuleSessionSummary,
  Question,
  CreateQuestionInput,
  QuestionnaireResult,
  CreateQuestionnaireResultInput,
} from "@/types";
import {
  DatabaseAdapter,
  RawUserRow,
  RawAttemptRow,
  RawObjectVisitRow,
  RawEquipmentCatalogRow,
  RawEquipmentCatalogSyncLogRow,
  RawModuleSessionEntryRow,
  RawQuestionRow,
  RawQuestionnaireResultRow,
} from "./types";
import {
  mapUserRow,
  mapAttemptRow,
  mapObjectVisitRow,
  mapEquipmentCatalogRow,
  mapEquipmentCatalogSyncLogRow,
  computeTotalsBySubmodule,
  makeSubmoduleSyncKey,
  mapModuleSessionEntryRow,
  summarizeModuleSessions,
  isValidClosedModuleSession,
  groupObjectVisitsBySubmodule,
  buildAttemptObjectVisitsSummary,
  filterModuleSessionEntries,
  normalizeLegacyModuleFields,
  mapQuestionRow,
  mapQuestionnaireResultRow,
  resolveUserPermissions,
  hashPassword,
  toUtcIsoString,
  isRunningAttemptStatusValue,
  sanitizeVisitObjectName,
} from "./utils";
import {
  ALL_MODULE_PERMISSION_FIELDS,
  CANONICAL_SUBMODULES,
  MAIN_MODULE_NAMES,
  VERIFIED_SEED_EQUIPMENT,
  getDefaultSubmoduleForModule,
  getSubmoduleDisplayName,
  normalizeSubmoduleId,
} from "../constants";
import { DEFAULT_SEED_USERS } from "./seed";
import type {
  PaginatedResult,
  UsersListStats,
  DashboardSummaryStats,
} from "@/types";
import { build7DayBuckets, isRunningAttemptStatusValue as _unusedStatusCheck } from "./utils";

void _unusedStatusCheck;

const POSTGRES_SCHEMA_VERSION = "2027_01_perf_indexes_v1";

const SAFE_USER_SELECT_COLUMNS = [
  "id",
  "email",
  "role",
  "status",
  "last_login",
  "name",
  "division",
  "designation",
  ...ALL_MODULE_PERMISSION_FIELDS,
].join(", ");

declare global {
  // eslint-disable-next-line no-var
  var _pgPools: Map<string, Pool> | undefined;
  // eslint-disable-next-line no-var
  var _pgInitPromises: Map<string, Promise<void>> | undefined;
  // eslint-disable-next-line no-var
  var _pgSchemaReady: Map<string, string> | undefined;
  // eslint-disable-next-line no-var
  var _pgLastSweepMs: Map<string, number> | undefined;
}

export class PostgresAdapter implements DatabaseAdapter {
  readonly dialect = "postgres" as const;
  private pool: Pool;
  private poolKey: string;
  private initPromise: Promise<void> | null = null;

  constructor(
    connectionString: string,
    ssl?: boolean | { rejectUnauthorized?: boolean },
  ) {
    this.poolKey = `${connectionString}::${Boolean(ssl)}`;

    if (!global._pgPools) global._pgPools = new Map();
    if (!global._pgInitPromises) global._pgInitPromises = new Map();
    if (!global._pgSchemaReady) global._pgSchemaReady = new Map();
    if (!global._pgLastSweepMs) global._pgLastSweepMs = new Map();

    const existingPool = global._pgPools.get(this.poolKey);
    if (existingPool) {
      this.pool = existingPool;
      return;
    }

    const parsedMax = Number(process.env.PG_POOL_MAX || 5);
    const config: PoolConfig = {
      connectionString,
      max: Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 5,
      min: 0,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 15000,
      allowExitOnIdle: true,
    };

    if (ssl) {
      config.ssl = ssl;
    }

    this.pool = new Pool(config);

    // Error handling on idle client
    this.pool.on("error", (err) => {
      console.error("Unexpected error on idle PostgreSQL client:", err);
    });

    global._pgPools.set(this.poolKey, this.pool);
  }

  public async init(): Promise<void> {
    if (global._pgSchemaReady?.get(this.poolKey) === POSTGRES_SCHEMA_VERSION) {
      return;
    }

    const sharedInFlight = global._pgInitPromises?.get(this.poolKey);
    if (sharedInFlight) {
      return sharedInFlight;
    }

    if (!this.initPromise) {
      const p = this.ensureSchemaInitialized().catch((err) => {
        // Never cache a failed/timed-out init promise in a warm serverless instance
        this.initPromise = null;
        global._pgInitPromises?.delete(this.poolKey);
        global._pgSchemaReady?.delete(this.poolKey);
        throw err;
      });
      this.initPromise = p;
      global._pgInitPromises?.set(this.poolKey, p);
    }
    return this.initPromise;
  }

  private async ensureSchemaInitialized(): Promise<void> {
    const client = await this.pool.connect();
    try {
      // Fast-path check: run at most 1 lightweight SELECT on cold container startup
      try {
        const meta = await client.query(
          `SELECT version FROM schema_metadata WHERE key = 'schema_version' LIMIT 1`,
        );
        if (meta.rows[0]?.version === POSTGRES_SCHEMA_VERSION) {
          global._pgSchemaReady?.set(this.poolKey, POSTGRES_SCHEMA_VERSION);
          global._pgInitPromises?.delete(this.poolKey);
          return;
        }
      } catch {
        // schema_metadata table does not exist yet — run full idempotent schema setup
      }
    } finally {
      client.release();
    }

    await this.initSchema();
    global._pgSchemaReady?.set(this.poolKey, POSTGRES_SCHEMA_VERSION);
    global._pgInitPromises?.delete(this.poolKey);
  }

  private async initSchema(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          email VARCHAR(255) UNIQUE NOT NULL,
          password VARCHAR(255) NOT NULL DEFAULT 'password123',
          role VARCHAR(50) NOT NULL DEFAULT 'crew',
          last_login TIMESTAMP WITH TIME ZONE DEFAULT NULL,
          status BOOLEAN NOT NULL DEFAULT TRUE,
          name VARCHAR(255) DEFAULT NULL,
          division VARCHAR(255) DEFAULT NULL,
          designation VARCHAR(255) DEFAULT NULL,
          interior_module_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          cab_familiarization_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          exterior_module_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          exterior_top_view_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          exterior_right_view_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          exterior_front_view_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          exterior_under_frame_view_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          starting_procedure_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          starting_procedure_mode_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          node_information_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          node_animation_mode_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          machine_room_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          machine_room_1_allowed BOOLEAN NOT NULL DEFAULT TRUE,
          machine_room_2_allowed BOOLEAN NOT NULL DEFAULT TRUE
        );

        CREATE TABLE IF NOT EXISTS attempts (
          id SERIAL PRIMARY KEY,
          attempt_number INTEGER DEFAULT 1,
          user_id INTEGER NOT NULL,
          module_id INTEGER NOT NULL,
          started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          ended_at TIMESTAMP WITH TIME ZONE,
          result VARCHAR(50) DEFAULT 'Yet To Attempt',
          steps JSONB DEFAULT '[]'::jsonb,
          attempt_status VARCHAR(50) DEFAULT 'Completed',
          last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
          end_reason VARCHAR(50) DEFAULT NULL
        );

        CREATE TABLE IF NOT EXISTS password_reset_otps (
          id SERIAL PRIMARY KEY,
          email VARCHAR(255) NOT NULL,
          otp VARCHAR(50),
          otp_hash VARCHAR(255) NOT NULL DEFAULT '',
          attempts INTEGER NOT NULL DEFAULT 0,
          max_attempts INTEGER NOT NULL DEFAULT 5,
          expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
          used BOOLEAN NOT NULL DEFAULT FALSE,
          reset_token_hash VARCHAR(255),
          reset_token_expires_at TIMESTAMP WITH TIME ZONE,
          reset_token_used BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS questions (
          id SERIAL PRIMARY KEY,
          question_text TEXT NOT NULL,
          option_a TEXT NOT NULL,
          option_b TEXT NOT NULL,
          option_c TEXT NOT NULL,
          option_d TEXT NOT NULL,
          correct_option VARCHAR(10) NOT NULL,
          language VARCHAR(10) NOT NULL DEFAULT 'en',
          module_id INTEGER DEFAULT NULL,
          submodule_id VARCHAR(32) DEFAULT NULL,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS questionnaire_results (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL,
          module_id INTEGER DEFAULT NULL,
          attempt_id INTEGER DEFAULT NULL,
          idempotency_key VARCHAR(255) DEFAULT NULL,
          correct_answers INTEGER NOT NULL,
          total_questions INTEGER NOT NULL,
          score_percentage DOUBLE PRECISION NOT NULL,
          answers JSONB DEFAULT '[]'::jsonb,
          submitted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );

        -- Ensure password_reset_otps has all security columns
        ALTER TABLE password_reset_otps ADD COLUMN IF NOT EXISTS otp_hash VARCHAR(255) NOT NULL DEFAULT '';
        ALTER TABLE password_reset_otps ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE password_reset_otps ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 5;
        ALTER TABLE password_reset_otps ADD COLUMN IF NOT EXISTS reset_token_hash VARCHAR(255);
        ALTER TABLE password_reset_otps ADD COLUMN IF NOT EXISTS reset_token_expires_at TIMESTAMP WITH TIME ZONE;
        ALTER TABLE password_reset_otps ADD COLUMN IF NOT EXISTS reset_token_used BOOLEAN NOT NULL DEFAULT FALSE;

        ALTER TABLE users ADD COLUMN IF NOT EXISTS name VARCHAR(255) DEFAULT NULL;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS division VARCHAR(255) DEFAULT NULL;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS designation VARCHAR(255) DEFAULT NULL;

        -- Ensure all module and submodule columns exist on legacy tables
        ALTER TABLE users ADD COLUMN IF NOT EXISTS interior_module_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS cab_familiarization_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS exterior_module_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS exterior_top_view_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS exterior_right_view_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS exterior_front_view_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS exterior_under_frame_view_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS starting_procedure_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS starting_procedure_mode_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS node_information_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS node_animation_mode_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS machine_room_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS machine_room_1_allowed BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS machine_room_2_allowed BOOLEAN NOT NULL DEFAULT TRUE;

        -- Ensure questions table has language and submodule_id columns
        ALTER TABLE questions ADD COLUMN IF NOT EXISTS language VARCHAR(10) NOT NULL DEFAULT 'en';
        ALTER TABLE questions ADD COLUMN IF NOT EXISTS submodule_id VARCHAR(32) DEFAULT NULL;

        -- Ensure questionnaire_results has attempt_id and idempotency_key
        ALTER TABLE questionnaire_results ADD COLUMN IF NOT EXISTS attempt_id INTEGER DEFAULT NULL;
        ALTER TABLE questionnaire_results ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(255) DEFAULT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_questionnaire_results_idempotency ON questionnaire_results(idempotency_key) WHERE idempotency_key IS NOT NULL;
        CREATE INDEX IF NOT EXISTS idx_questionnaire_results_attempt_id ON questionnaire_results(attempt_id);

        -- Ensure attempts has last_seen_at and end_reason
        ALTER TABLE attempts ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;
        ALTER TABLE attempts ADD COLUMN IF NOT EXISTS end_reason VARCHAR(50) DEFAULT NULL;
        CREATE INDEX IF NOT EXISTS idx_attempts_running_last_seen ON attempts(attempt_status, last_seen_at);

        CREATE TABLE IF NOT EXISTS object_visits (
          id SERIAL PRIMARY KEY,
          attempt_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          module_id INTEGER NOT NULL,
          submodule_id VARCHAR(100) DEFAULT NULL,
          object_id VARCHAR(255) NOT NULL,
          object_name TEXT DEFAULT NULL,
          visited_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(attempt_id, module_id, object_id)
        );
        ALTER TABLE object_visits ADD COLUMN IF NOT EXISTS submodule_id VARCHAR(100) DEFAULT NULL;
        ALTER TABLE object_visits ADD COLUMN IF NOT EXISTS object_name TEXT DEFAULT NULL;
        CREATE INDEX IF NOT EXISTS idx_object_visits_attempt_module ON object_visits(attempt_id, module_id);
        CREATE INDEX IF NOT EXISTS idx_object_visits_attempt_mod_sub ON object_visits(attempt_id, module_id, submodule_id);

        CREATE TABLE IF NOT EXISTS equipment_catalog (
          id SERIAL PRIMARY KEY,
          object_id VARCHAR(255) UNIQUE NOT NULL,
          equipment_name TEXT DEFAULT NULL,
          module_id INTEGER NOT NULL,
          main_module VARCHAR(100) NOT NULL,
          submodule_id VARCHAR(100) NOT NULL,
          sub_module_name VARCHAR(255) DEFAULT NULL,
          is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
          catalog_version VARCHAR(100) DEFAULT NULL,
          created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        ALTER TABLE equipment_catalog ADD COLUMN IF NOT EXISTS sub_module_name VARCHAR(255) DEFAULT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_equipment_catalog_object_id ON equipment_catalog(object_id);
        CREATE INDEX IF NOT EXISTS idx_equipment_catalog_mod_sub_elig ON equipment_catalog(module_id, submodule_id, is_eligible);

        CREATE TABLE IF NOT EXISTS equipment_catalog_sync_logs (
          id SERIAL PRIMARY KEY,
          catalog_version VARCHAR(100) NOT NULL,
          synced_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          synced_by VARCHAR(255) DEFAULT NULL,
          source VARCHAR(50) DEFAULT 'admin_ui',
          total_items INTEGER NOT NULL DEFAULT 0,
          eligible_items INTEGER NOT NULL DEFAULT 0,
          created_count INTEGER NOT NULL DEFAULT 0,
          updated_count INTEGER NOT NULL DEFAULT 0,
          unchanged_count INTEGER NOT NULL DEFAULT 0,
          marked_ineligible_count INTEGER NOT NULL DEFAULT 0
        );
        ALTER TABLE equipment_catalog_sync_logs ADD COLUMN IF NOT EXISTS source VARCHAR(50) DEFAULT 'admin_ui';
        ALTER TABLE equipment_catalog_sync_logs ADD COLUMN IF NOT EXISTS created_count INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE equipment_catalog_sync_logs ADD COLUMN IF NOT EXISTS updated_count INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE equipment_catalog_sync_logs ADD COLUMN IF NOT EXISTS unchanged_count INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE equipment_catalog_sync_logs ADD COLUMN IF NOT EXISTS marked_ineligible_count INTEGER NOT NULL DEFAULT 0;

        CREATE TABLE IF NOT EXISTS equipment_catalog_submodule_syncs (
          id SERIAL PRIMARY KEY,
          module_id INTEGER NOT NULL,
          main_module VARCHAR(100) NOT NULL,
          submodule_id VARCHAR(100) NOT NULL,
          catalog_version VARCHAR(100) NOT NULL,
          synced_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          synced_by VARCHAR(255) DEFAULT NULL,
          total_items INTEGER NOT NULL DEFAULT 0,
          eligible_items INTEGER NOT NULL DEFAULT 0,
          UNIQUE(module_id, submodule_id)
        );

        CREATE TABLE IF NOT EXISTS module_session_entries (
          id SERIAL PRIMARY KEY,
          entry_id VARCHAR(255) UNIQUE NOT NULL,
          user_id INTEGER NOT NULL,
          attempt_id INTEGER NOT NULL,
          module_id INTEGER DEFAULT NULL,
          main_module VARCHAR(100) NOT NULL,
          sub_module VARCHAR(100) NOT NULL,
          entry_sequence INTEGER NOT NULL,
          entry_timestamp_utc VARCHAR(100) NOT NULL,
          exit_timestamp_utc VARCHAR(100) DEFAULT NULL,
          duration_seconds DOUBLE PRECISION DEFAULT NULL,
          is_open BOOLEAN NOT NULL DEFAULT FALSE,
          closed_reason VARCHAR(100) DEFAULT NULL,
          created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_module_sessions_attempt_id ON module_session_entries(attempt_id);
        CREATE INDEX IF NOT EXISTS idx_module_sessions_attempt_user ON module_session_entries(attempt_id, user_id);
        CREATE INDEX IF NOT EXISTS idx_module_sessions_attempt_mod_sub ON module_session_entries(attempt_id, main_module, sub_module);
        CREATE INDEX IF NOT EXISTS idx_module_sessions_user_mod_sub ON module_session_entries(user_id, main_module, sub_module);

        CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
        CREATE INDEX IF NOT EXISTS idx_users_lower_email ON users(LOWER(email));
        CREATE INDEX IF NOT EXISTS idx_attempts_user_id ON attempts(user_id);
        CREATE INDEX IF NOT EXISTS idx_attempts_started_at ON attempts(started_at DESC);
        CREATE INDEX IF NOT EXISTS idx_attempts_user_started ON attempts(user_id, started_at DESC);
        CREATE INDEX IF NOT EXISTS idx_object_visits_attempt_id ON object_visits(attempt_id);
        CREATE INDEX IF NOT EXISTS idx_questionnaire_results_user_submitted ON questionnaire_results(user_id, submitted_at DESC);

        CREATE TABLE IF NOT EXISTS schema_metadata (
          key VARCHAR(100) PRIMARY KEY,
          version VARCHAR(100) NOT NULL,
          updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Idempotent seed of ONLY the 4 verified Interior equipment items (never overwrites later syncs)
      for (const eq of VERIFIED_SEED_EQUIPMENT) {
        await client.query(
          `
          INSERT INTO equipment_catalog (
            object_id, equipment_name, module_id, main_module, submodule_id, sub_module_name, is_eligible, catalog_version
          ) VALUES ($1, $2, $3, $4, $5, $6, TRUE, 'seed_verified_v1')
          ON CONFLICT (object_id) DO NOTHING
          `,
          [eq.object_id, eq.equipment_name, eq.module_id, eq.main_module, eq.submodule_id, eq.submodule_id],
        );
      }

      // Idempotently normalize legacy Unity submodule spellings (e.g. "MachineRoom_2" -> "Machine_Room_2")
      await this.normalizeLegacySubmoduleRows(client);

      // Check if users table is empty and seed if needed
      const countRes = await client.query(
        "SELECT COUNT(*) as count FROM users",
      );
      const count = parseInt(countRes.rows[0]?.count || "0", 10);
      if (count === 0) {
        await this.seedInitialData(client);
      }

      // Record schema version so subsequent cold starts skip redundant DDL
      await client.query(
        `
        INSERT INTO schema_metadata (key, version, updated_at)
        VALUES ('schema_version', $1, CURRENT_TIMESTAMP)
        ON CONFLICT (key) DO UPDATE SET
          version = EXCLUDED.version,
          updated_at = CURRENT_TIMESTAMP
        `,
        [POSTGRES_SCHEMA_VERSION],
      );
    } finally {
      client.release();
    }
  }

  private async normalizeLegacySubmoduleRows(client: any): Promise<void> {
    const canonicalSubs = CANONICAL_SUBMODULES.map((c) => c.submodule_id);
    const canonicalMains = Array.from(
      new Set(CANONICAL_SUBMODULES.map((c) => c.main_module)),
    );

    const visitRes = await client.query(
      `SELECT id, module_id, submodule_id FROM object_visits
       WHERE submodule_id IS NOT NULL
         AND NOT (submodule_id = ANY($1::text[]))`,
      [canonicalSubs],
    );
    for (const vr of visitRes.rows) {
      const norm = normalizeLegacyModuleFields(
        vr.submodule_id,
        vr.module_id !== null && vr.module_id !== undefined
          ? Number(vr.module_id)
          : null,
        null,
      );
      if (norm.submodule_id && norm.submodule_id !== vr.submodule_id) {
        await client.query(
          `UPDATE object_visits SET submodule_id = $1 WHERE id = $2`,
          [norm.submodule_id, vr.id],
        );
      }
    }

    const sessionRes = await client.query(
      `SELECT id, module_id, main_module, sub_module FROM module_session_entries
       WHERE module_id IS NULL
          OR NOT (sub_module = ANY($1::text[]))
          OR NOT (main_module = ANY($2::text[]))`,
      [canonicalSubs, canonicalMains],
    );
    for (const sr of sessionRes.rows) {
      const curMod =
        sr.module_id !== null && sr.module_id !== undefined
          ? Number(sr.module_id)
          : null;
      const norm = normalizeLegacyModuleFields(
        sr.sub_module,
        curMod,
        sr.main_module,
      );
      const nextSub = norm.submodule_id ?? String(sr.sub_module);
      const nextMain = norm.main_module || String(sr.main_module);
      if (
        norm.module_id !== curMod ||
        nextMain !== String(sr.main_module) ||
        nextSub !== String(sr.sub_module)
      ) {
        await client.query(
          `UPDATE module_session_entries
           SET module_id = $1, main_module = $2, sub_module = $3
           WHERE id = $4`,
          [norm.module_id, nextMain, nextSub, sr.id],
        );
      }
    }
  }

  private async seedInitialData(client: any): Promise<void> {
    const permColsSql = ALL_MODULE_PERMISSION_FIELDS.join(", ");
    const permPlaceholders = ALL_MODULE_PERMISSION_FIELDS.map(
      (_, idx) => `$${idx + 9}`,
    ).join(", ");

    for (const u of DEFAULT_SEED_USERS) {
      const perms = resolveUserPermissions(u, true);
      const permValues = ALL_MODULE_PERMISSION_FIELDS.map((f) =>
        Boolean(perms[f]),
      );
      await client.query(
        `
        INSERT INTO users (
          email, role, status, last_login, password, name, division, designation,
          ${permColsSql}
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${permPlaceholders})
        ON CONFLICT (email) DO NOTHING
        `,
        [
          u.email,
          u.role,
          u.status !== false,
          u.last_login ? new Date(u.last_login) : null,
          u.password,
          (u as any).name || null,
          (u as any).division || null,
          (u as any).designation || null,
          ...permValues,
        ],
      );
    }
  }

  // --- Users CRUD ---

  public async getAllUsers(): Promise<User[]> {
    await this.init();
    const res = await this.pool.query(
      `SELECT ${SAFE_USER_SELECT_COLUMNS} FROM users ORDER BY id ASC`,
    );
    return res.rows.map((row: RawUserRow) => mapUserRow(row));
  }

  public async getUsersPaginated(options?: {
    page?: number;
    limit?: number;
    search?: string;
  }): Promise<PaginatedResult<User> & { stats: UsersListStats }> {
    await this.init();
    const page = Math.max(1, Number(options?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(options?.limit) || 20));
    const offset = (page - 1) * limit;
    const search = (options?.search || "").trim();

    const params: any[] = [];
    let whereSql = "";
    if (search) {
      params.push(`%${search}%`);
      whereSql = `WHERE (email ILIKE $1 OR COALESCE(name, '') ILIKE $1 OR COALESCE(role, '') ILIKE $1)`;
    }

    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const [rowsRes, countRes, globalStatsRes] = await Promise.all([
      this.pool.query(
        `SELECT ${SAFE_USER_SELECT_COLUMNS} FROM users ${whereSql} ORDER BY id ASC LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        [...params, limit, offset],
      ),
      this.pool.query(
        `SELECT COUNT(*)::int AS total FROM users ${whereSql}`,
        params,
      ),
      this.pool.query(`
        SELECT
          COUNT(*)::int AS total_users,
          COALESCE(SUM(CASE WHEN status THEN 1 ELSE 0 END), 0)::int AS active_users,
          COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0)::int AS admin_count,
          COALESCE(SUM(CASE WHEN role != 'admin' THEN 1 ELSE 0 END), 0)::int AS crew_count
        FROM users
      `),
    ]);

    const total = Number(countRes.rows[0]?.total || 0);
    const gs = globalStatsRes.rows[0] || {};
    return {
      items: rowsRes.rows.map((row: RawUserRow) => mapUserRow(row)),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
      stats: {
        total_users: Number(gs.total_users || 0),
        active_users: Number(gs.active_users || 0),
        admin_count: Number(gs.admin_count || 0),
        crew_count: Number(gs.crew_count || 0),
      },
    };
  }

  public async getUserById(id: number): Promise<User | null> {
    await this.init();
    const res = await this.pool.query("SELECT * FROM users WHERE id = $1", [
      id,
    ]);
    if (res.rows.length === 0) return null;
    return mapUserRow(res.rows[0] as RawUserRow);
  }

  public async getUserByEmail(email: string): Promise<User | null> {
    await this.init();
    const res = await this.pool.query(
      "SELECT * FROM users WHERE LOWER(email) = LOWER($1)",
      [email.trim()],
    );
    if (res.rows.length === 0) return null;
    return mapUserRow(res.rows[0] as RawUserRow);
  }

  public async createUser(
    userData: Omit<User, "id" | "last_login">,
  ): Promise<User> {
    await this.init();
    const rawPwd = userData.password || "password123";
    const passwordToSave = rawPwd.startsWith("$2b$")
      ? rawPwd
      : hashPassword(rawPwd);

    const perms = resolveUserPermissions(userData, true);
    const permColsSql = ALL_MODULE_PERMISSION_FIELDS.join(", ");
    const permPlaceholders = ALL_MODULE_PERMISSION_FIELDS.map(
      (_, idx) => `$${idx + 9}`,
    ).join(", ");
    const permValues = ALL_MODULE_PERMISSION_FIELDS.map((f) =>
      Boolean(perms[f]),
    );

    const lastLoginToSave = (userData as any).last_login
      ? new Date((userData as any).last_login)
      : null;

    const res = await this.pool.query(
      `
      INSERT INTO users (
        email, role, status, last_login, password, name, division, designation,
        ${permColsSql}
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${permPlaceholders})
      RETURNING *
      `,
      [
        userData.email.trim(),
        userData.role === "admin" ? "admin" : "crew",
        userData.status !== false,
        lastLoginToSave,
        passwordToSave,
        userData.name || null,
        userData.division || null,
        userData.designation || null,
        ...permValues,
      ],
    );

    return mapUserRow(res.rows[0] as RawUserRow);
  }

  public async updateUser(
    id: number,
    updates: Partial<User>,
  ): Promise<User | null> {
    await this.init();
    const current = await this.getUserById(id);
    if (!current) return null;

    const merged = { ...current, ...updates };

    let passwordToSave = current.password || hashPassword("password123");
    if (updates.password && updates.password.trim()) {
      passwordToSave = updates.password.startsWith("$2b$")
        ? updates.password
        : hashPassword(updates.password);
    }

    const perms = resolveUserPermissions(merged, true);
    const permSetSql = ALL_MODULE_PERMISSION_FIELDS.map(
      (c, idx) => `${c} = $${idx + 9}`,
    ).join(",\n        ");
    const permValues = ALL_MODULE_PERMISSION_FIELDS.map((f) =>
      Boolean(perms[f]),
    );
    const idParamIndex = ALL_MODULE_PERMISSION_FIELDS.length + 9;

    const lastLoginToSave =
      updates.last_login !== undefined
        ? updates.last_login
          ? new Date(updates.last_login)
          : null
        : current.last_login
          ? new Date(current.last_login)
          : null;

    const res = await this.pool.query(
      `
      UPDATE users SET
        email = $1,
        role = $2,
        status = $3,
        last_login = $4,
        password = $5,
        name = $6,
        division = $7,
        designation = $8,
        ${permSetSql}
      WHERE id = $${idParamIndex}
      RETURNING *
      `,
      [
        merged.email.trim(),
        merged.role === "admin" ? "admin" : "crew",
        Boolean(merged.status),
        lastLoginToSave,
        passwordToSave,
        merged.name || null,
        merged.division || null,
        merged.designation || null,
        ...permValues,
        id,
      ],
    );

    if (res.rows.length === 0) return null;
    return mapUserRow(res.rows[0] as RawUserRow);
  }

  public async deleteUser(id: number): Promise<boolean> {
    await this.init();
    const res = await this.pool.query("DELETE FROM users WHERE id = $1", [id]);
    return (res.rowCount ?? 0) > 0;
  }

  // --- Attempts CRUD ---

  private async maybeEndStaleHeartbeatAttempts(minIntervalMs = 15000): Promise<void> {
    const now = Date.now();
    const last = global._pgLastSweepMs?.get(this.poolKey) || 0;
    if (now - last < minIntervalMs) {
      return;
    }
    global._pgLastSweepMs?.set(this.poolKey, now);
    await this.endStaleHeartbeatAttempts();
  }

  public async getDashboardStats(options?: {
    userId?: number;
    tzOffsetMinutes?: number;
  }): Promise<DashboardSummaryStats> {
    await this.init();
    await this.maybeEndStaleHeartbeatAttempts();

    const hasUser =
      typeof options?.userId === "number" && Number.isInteger(options.userId);
    const params: any[] = hasUser ? [options!.userId] : [];
    const userWhere = hasUser ? "WHERE user_id = $1" : "";
    const recentWhere = hasUser
      ? "WHERE user_id = $1 AND started_at >= NOW() - INTERVAL '9 days'"
      : "WHERE started_at >= NOW() - INTERVAL '9 days'";

    const runningExpr = `(
      LOWER(TRIM(COALESCE(attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
      OR (ended_at IS NULL AND LOWER(TRIM(COALESCE(result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
    )`;
    const effectiveResultExpr = `UPPER(TRIM(COALESCE(
      NULLIF(TRIM(result), ''),
      CASE WHEN jsonb_typeof(steps) = 'object' THEN COALESCE(steps->'summary'->>'result', steps->>'result', '') ELSE '' END
    )))`;

    const [attemptAggRes, recentRes, userAggRes] = await Promise.all([
      this.pool.query(
        `
        SELECT
          COUNT(*)::int AS total_attempts,
          COALESCE(SUM(CASE WHEN ${runningExpr} THEN 1 ELSE 0 END), 0)::int AS running_attempts,
          COALESCE(SUM(CASE WHEN NOT ${runningExpr} AND ${effectiveResultExpr} IN ('PASS', 'PASSED') THEN 1 ELSE 0 END), 0)::int AS total_successful
        FROM attempts
        ${userWhere}
        `,
        params,
      ),
      this.pool.query(
        `SELECT module_id, started_at FROM attempts ${recentWhere}`,
        params,
      ),
      hasUser
        ? Promise.resolve({ rows: [{ total_users: 1, active_users: 1 }] })
        : this.pool.query(`
            SELECT
              COUNT(*)::int AS total_users,
              COALESCE(SUM(CASE WHEN status THEN 1 ELSE 0 END), 0)::int AS active_users
            FROM users
          `),
    ]);

    const agg = attemptAggRes.rows[0] || {};
    const totalAttempts = Number(agg.total_attempts || 0);
    const runningAttempts = Number(agg.running_attempts || 0);
    const totalSuccessful = Number(agg.total_successful || 0);
    const totalFailed = Math.max(0, totalAttempts - runningAttempts - totalSuccessful);
    const buckets = build7DayBuckets(
      recentRes.rows as Array<{ module_id: number; started_at: Date }>,
      options?.tzOffsetMinutes || 0,
    );
    const uAgg = userAggRes.rows[0] || {};

    return {
      total_users: Number(uAgg.total_users || 0),
      active_users: Number(uAgg.active_users || 0),
      total_attempts: totalAttempts,
      total_successful: totalSuccessful,
      total_failed: totalFailed,
      running_attempts: runningAttempts,
      labels: buckets.labels,
      recent_attempts_7_days: buckets.recent_attempts_7_days,
      module_stats: buckets.module_stats,
      modules_data: buckets.module_stats,
    };
  }

  public async getAttemptsPaginated(options?: {
    page?: number;
    limit?: number;
    userId?: number;
    moduleId?: number;
    slim?: boolean;
    includeTelemetry?: boolean;
  }): Promise<PaginatedResult<Attempt>> {
    await this.init();
    await this.maybeEndStaleHeartbeatAttempts();

    const page = Math.max(1, Number(options?.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(options?.limit) || 20));
    const offset = (page - 1) * limit;
    const slim = Boolean(options?.slim);
    const includeTelemetry =
      options?.includeTelemetry !== undefined ? options.includeTelemetry : !slim;

    const conditions: string[] = [];
    const params: any[] = [];
    if (options?.userId !== undefined) {
      params.push(options.userId);
      conditions.push(`a.user_id = $${params.length}`);
    }
    if (options?.moduleId !== undefined) {
      params.push(options.moduleId);
      conditions.push(`a.module_id = $${params.length}`);
    }
    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const [countRes, rowsRes] = await Promise.all([
      this.pool.query(
        `SELECT COUNT(*)::int AS total FROM attempts a ${whereSql}`,
        params,
      ),
      this.pool.query(
        `
        SELECT
          a.id, a.attempt_number, a.user_id, a.module_id, a.started_at, a.ended_at,
          a.result, a.steps, a.attempt_status, a.last_seen_at, a.end_reason,
          u.email AS user_email, u.name AS user_name,
          u.division AS user_division, u.designation AS user_designation
        FROM attempts a
        LEFT JOIN users u ON a.user_id = u.id
        ${whereSql}
        ORDER BY a.id DESC
        LIMIT $${limitIdx} OFFSET $${offsetIdx}
        `,
        [...params, limit, offset],
      ),
    ]);

    const total = Number(countRes.rows[0]?.total || 0);
    const rawRows = rowsRes.rows as RawAttemptRow[];
    if (rawRows.length === 0) {
      return {
        items: [],
        pagination: {
          page,
          limit,
          total,
          total_pages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    }

    let visitsByAttempt = new Map<number, ObjectVisit[]>();
    let sessionsByAttempt = new Map<number, ModuleSessionEntry[]>();
    let catalogItems: EquipmentCatalogItem[] = [];
    let syncedSubmodules = new Set<string>();

    if (includeTelemetry) {
      const attemptIds = rawRows.map((r) => Number(r.id));
      const [visitsRes, sessionsRes, catalogRes, synced] = await Promise.all([
        this.pool.query(
          `SELECT id, attempt_id, user_id, module_id, submodule_id, object_id, object_name, visited_at
           FROM object_visits
           WHERE attempt_id = ANY($1::int[])
           ORDER BY id ASC`,
          [attemptIds],
        ),
        this.pool.query(
          `SELECT id, entry_id, user_id, attempt_id, module_id, main_module, sub_module,
                  entry_sequence, entry_timestamp_utc, exit_timestamp_utc, duration_seconds,
                  is_open, closed_reason, created_at, updated_at
           FROM module_session_entries
           WHERE attempt_id = ANY($1::int[])
           ORDER BY entry_sequence ASC, id ASC`,
          [attemptIds],
        ),
        this.pool.query(
          `SELECT id, object_id, equipment_name, module_id, main_module, submodule_id,
                  sub_module_name, is_eligible, catalog_version, created_at, updated_at
           FROM equipment_catalog
           ORDER BY id ASC`,
        ),
        this.getSyncedSubmoduleKeys(),
      ]);

      catalogItems = (catalogRes.rows as RawEquipmentCatalogRow[]).map(
        mapEquipmentCatalogRow,
      );
      syncedSubmodules = synced;

      for (const vr of visitsRes.rows as RawObjectVisitRow[]) {
        const mapped = mapObjectVisitRow(vr);
        const list = visitsByAttempt.get(mapped.attempt_id) ?? [];
        list.push(mapped);
        visitsByAttempt.set(mapped.attempt_id, list);
      }

      for (const sr of sessionsRes.rows as RawModuleSessionEntryRow[]) {
        const mapped = mapModuleSessionEntryRow(sr);
        const list = sessionsByAttempt.get(mapped.attempt_id) ?? [];
        list.push(mapped);
        sessionsByAttempt.set(mapped.attempt_id, list);
      }
    }

    const items = rawRows.map((row) => {
      const attempt = mapAttemptRow(row, { slim });
      if (includeTelemetry) {
        attempt.object_visits = groupObjectVisitsBySubmodule(
          visitsByAttempt.get(attempt.id) ?? [],
          catalogItems,
          syncedSubmodules,
        );
        attempt.module_sessions = summarizeModuleSessions(
          sessionsByAttempt.get(attempt.id) ?? [],
        );
      }
      return attempt;
    });

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  public async getAllAttempts(): Promise<Attempt[]> {
    await this.init();
    await this.maybeEndStaleHeartbeatAttempts();
    const res = await this.pool.query(`
      SELECT 
        a.*,
        u.email as user_email,
        u.name as user_name,
        u.division as user_division,
        u.designation as user_designation
      FROM attempts a
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY a.id DESC
    `);

    const visitsRes = await this.pool.query(
      `SELECT * FROM object_visits ORDER BY id ASC`,
    );
    const visitsByAttempt = new Map<number, ObjectVisit[]>();
    for (const vr of visitsRes.rows as RawObjectVisitRow[]) {
      const mapped = mapObjectVisitRow(vr);
      const list = visitsByAttempt.get(mapped.attempt_id) ?? [];
      list.push(mapped);
      visitsByAttempt.set(mapped.attempt_id, list);
    }

    const catalogRes = await this.pool.query(
      `SELECT * FROM equipment_catalog ORDER BY id ASC`,
    );
    const catalogItems = (catalogRes.rows as RawEquipmentCatalogRow[]).map(
      mapEquipmentCatalogRow,
    );
    const syncedSubmodules = await this.getSyncedSubmoduleKeys();

    const sessionsRes = await this.pool.query(
      `SELECT * FROM module_session_entries ORDER BY entry_sequence ASC, id ASC`,
    );
    const sessionsByAttempt = new Map<number, ModuleSessionEntry[]>();
    for (const sr of sessionsRes.rows as RawModuleSessionEntryRow[]) {
      const mapped = mapModuleSessionEntryRow(sr);
      const list = sessionsByAttempt.get(mapped.attempt_id) ?? [];
      list.push(mapped);
      sessionsByAttempt.set(mapped.attempt_id, list);
    }

    return res.rows.map((row: RawAttemptRow) => {
      const attempt = mapAttemptRow(row);
      const attemptVisits = visitsByAttempt.get(attempt.id) ?? [];
      attempt.object_visits = groupObjectVisitsBySubmodule(
        attemptVisits,
        catalogItems,
        syncedSubmodules,
      );
      attempt.module_sessions = summarizeModuleSessions(
        sessionsByAttempt.get(attempt.id) ?? [],
      );
      return attempt;
    });
  }

  private async getSyncedSubmoduleKeys(
    querier: { query: (sql: string, params?: any[]) => Promise<{ rows: any[] }> } = this.pool,
  ): Promise<Set<string>> {
    const syncRes = await querier.query(
      `SELECT module_id, submodule_id FROM equipment_catalog_submodule_syncs`,
    );
    const set = new Set<string>();
    for (const sr of syncRes.rows as Array<{
      module_id: number;
      submodule_id: string;
    }>) {
      set.add(
        makeSubmoduleSyncKey(Number(sr.module_id), String(sr.submodule_id)),
      );
    }
    return set;
  }

  public async getAttemptById(id: number): Promise<Attempt | null> {
    await this.init();
    const res = await this.pool.query(
      `
      SELECT 
        a.*,
        u.email as user_email,
        u.name as user_name,
        u.division as user_division,
        u.designation as user_designation
      FROM attempts a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.id = $1
      `,
      [id],
    );
    if (res.rows.length === 0) return null;
    const attempt = mapAttemptRow(res.rows[0] as RawAttemptRow);
    const [visitsRes, catalogRes, syncedSubmodules, sessionsRes] = await Promise.all([
      this.pool.query(
        `SELECT * FROM object_visits WHERE attempt_id = $1 ORDER BY id ASC`,
        [id],
      ),
      this.pool.query(
        `SELECT * FROM equipment_catalog ORDER BY id ASC`,
      ),
      this.getSyncedSubmoduleKeys(),
      this.pool.query(
        `SELECT * FROM module_session_entries WHERE attempt_id = $1 ORDER BY entry_sequence ASC, id ASC`,
        [id],
      ),
    ]);
    const catalogItems = (catalogRes.rows as RawEquipmentCatalogRow[]).map(
      mapEquipmentCatalogRow,
    );
    attempt.object_visits = groupObjectVisitsBySubmodule(
      (visitsRes.rows as RawObjectVisitRow[]).map(mapObjectVisitRow),
      catalogItems,
      syncedSubmodules,
    );
    attempt.module_sessions = summarizeModuleSessions(
      (sessionsRes.rows as RawModuleSessionEntryRow[]).map(
        mapModuleSessionEntryRow,
      ),
    );
    return attempt;
  }

  public async getLatestRunningAttempt(
    userId: number,
    moduleId?: number,
  ): Promise<Attempt | null> {
    await this.init();
    await this.endStaleHeartbeatAttempts();
    let query = `
      SELECT 
        a.*,
        u.email as user_email,
        u.name as user_name,
        u.division as user_division,
        u.designation as user_designation
      FROM attempts a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.user_id = $1
        AND (
          LOWER(TRIM(COALESCE(a.attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
          OR (a.ended_at IS NULL AND LOWER(TRIM(COALESCE(a.result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
        )
    `;
    const params: any[] = [userId];

    if (moduleId !== undefined && moduleId !== null && !isNaN(Number(moduleId))) {
      query += ` AND a.module_id = $2`;
      params.push(Number(moduleId));
    }

    query += ` ORDER BY a.id DESC LIMIT 1`;

    let res = await this.pool.query(query, params);

    // Fallback without module_id filter if not found
    if (res.rows.length === 0 && moduleId !== undefined && moduleId !== null) {
      const fallbackQuery = `
        SELECT 
          a.*,
          u.email as user_email,
          u.name as user_name,
          u.division as user_division,
          u.designation as user_designation
        FROM attempts a
        LEFT JOIN users u ON a.user_id = u.id
        WHERE a.user_id = $1
          AND (
            LOWER(TRIM(COALESCE(a.attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
            OR (a.ended_at IS NULL AND LOWER(TRIM(COALESCE(a.result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
          )
        ORDER BY a.id DESC LIMIT 1
      `;
      res = await this.pool.query(fallbackQuery, [userId]);
    }

    if (res.rows.length === 0) return null;
    return mapAttemptRow(res.rows[0] as RawAttemptRow);
  }

  public async createAttempt(
    attemptData: Omit<Attempt, "id">,
  ): Promise<Attempt> {
    await this.init();

    const isRunning = isRunningAttemptStatusValue(attemptData.attempt_status);

    const finalStatus = isRunning
      ? "Running"
      : attemptData.attempt_status || "Ended";

    const finalResult =
      attemptData.assessment_result ||
      attemptData.result ||
      (isRunning
        ? "IN PROGRESS"
        : typeof attemptData.score === "number" && attemptData.score >= 60
          ? "PASS"
          : (typeof attemptData.score === "number" ? "FAIL" : "FAIL"));

    const finalEndedAt = isRunning
      ? (attemptData.completed_at || (attemptData as any).ended_at ? new Date(attemptData.completed_at || (attemptData as any).ended_at) : null)
      : (attemptData.completed_at || (attemptData as any).ended_at ? new Date(attemptData.completed_at || (attemptData as any).ended_at) : new Date());

    const finalLastSeenAt = toUtcIsoString(
      attemptData.last_seen_at ?? attemptData.lastSeenAt,
    );
    const finalEndReason = isRunning
      ? null
      : (attemptData.end_reason ?? attemptData.endReason ?? "submitted");

    let stepsJson = "";
    if (
      attemptData.performance ||
      attemptData.telemetry ||
      attemptData.scores_breakdown ||
      attemptData.marksBreakdown ||
      attemptData.performances ||
      attemptData.summary ||
      attemptData.mistakes ||
      (attemptData as any).raw_data
    ) {
      stepsJson = JSON.stringify({
        ...attemptData,
        attempt_status: finalStatus,
        result: finalResult,
        end_reason: finalEndReason,
        last_seen_at: finalLastSeenAt,
        steps: Array.isArray((attemptData as any).steps)
          ? (attemptData as any).steps
          : undefined,
      });
    } else if (Array.isArray((attemptData as any).steps)) {
      stepsJson = JSON.stringify((attemptData as any).steps);
    } else if (typeof attemptData.score === "number") {
      const score = Math.max(0, Math.min(100, Math.round(attemptData.score)));
      const totalSteps = 20;
      const passCount = Math.round((score / 100) * totalSteps);
      const stepArray: boolean[] = [];
      for (let i = 0; i < totalSteps; i++) {
        stepArray.push(i < passCount);
      }
      stepsJson = JSON.stringify([stepArray]);
    } else {
      stepsJson = JSON.stringify({
        attempt_status: finalStatus,
        result: finalResult,
        end_reason: finalEndReason,
        last_seen_at: finalLastSeenAt,
      });
    }

    const res = await this.pool.query(
      `
      INSERT INTO attempts (
        attempt_number, user_id, module_id, started_at, ended_at, result, steps, attempt_status, last_seen_at, end_reason
      ) VALUES (
        1, $1, $2, $3, $4, $5, $6, $7, $8, $9
      )
      RETURNING *
      `,
      [
        attemptData.user_id,
        attemptData.module_id,
        attemptData.started_at ? new Date(attemptData.started_at) : new Date(),
        finalEndedAt,
        finalResult,
        stepsJson,
        finalStatus,
        finalLastSeenAt ? new Date(finalLastSeenAt) : null,
        finalEndReason,
      ],
    );

    const created = await this.getAttemptById(res.rows[0].id);
    if (!created) {
      throw new Error(
        "Failed to retrieve created attempt from PostgreSQL database",
      );
    }
    return created;
  }

  public async updateAttempt(
    id: number,
    updates: Partial<Attempt>,
  ): Promise<Attempt | null> {
    await this.init();
    const current = await this.getAttemptById(id);
    if (!current) return null;

    const rawStatusInput = updates.attempt_status || (updates as any).status || "";
    const rawStatus = String(rawStatusInput).trim().toLowerCase();
    const isRunning = isRunningAttemptStatusValue(rawStatus);

    const finalStatus = rawStatusInput
      ? (isRunning
          ? "Running"
          : (rawStatus === "ended" || rawStatus === "end"
              ? "Ended"
              : rawStatus === "completed"
                ? "Completed"
                : rawStatus === "failed"
                  ? "Failed"
                  : String(rawStatusInput).trim()))
      : "Ended";

    const finalResult =
      updates.assessment_result ||
      updates.result ||
      (isRunning
        ? "IN PROGRESS"
        : typeof updates.score === "number" && updates.score >= 60
          ? "PASS"
          : (typeof updates.score === "number" ? "FAIL" : current.result));

    const finalEndedAt = isRunning
      ? (updates.completed_at || (updates as any).ended_at ? new Date((updates.completed_at || (updates as any).ended_at)!) : null)
      : (updates.completed_at || updates.completedAt || (updates as any).ended_at
          ? new Date((updates.completed_at || updates.completedAt || (updates as any).ended_at)!)
          : new Date());

    const finalLastSeenAt =
      updates.last_seen_at !== undefined || updates.lastSeenAt !== undefined
        ? toUtcIsoString(updates.last_seen_at ?? updates.lastSeenAt)
        : (current.last_seen_at ?? null);

    const finalEndReason = isRunning
      ? null
      : (updates.end_reason ?? updates.endReason ?? current.end_reason ?? null);

    const mergedPayload: any = {
      ...(current.raw_data || {}),
      ...updates,
      attempt_status: finalStatus,
      result: finalResult,
      completed_at: finalEndedAt ? finalEndedAt.toISOString() : null,
      last_seen_at: finalLastSeenAt,
      end_reason: finalEndReason,
    };

    if (updates.summary !== undefined) {
      mergedPayload.summary = updates.summary;
    }
    if (updates.performance !== undefined) {
      mergedPayload.performance = updates.performance;
    }
    if (updates.telemetry !== undefined) {
      mergedPayload.telemetry = updates.telemetry;
    }

    const stepsJson = JSON.stringify(mergedPayload);

    const startedAt = updates.started_at
      ? new Date(updates.started_at)
      : (current.started_at ? new Date(current.started_at) : new Date());

    await this.pool.query(
      `
      UPDATE attempts SET
        module_id = $1,
        started_at = $2,
        ended_at = $3,
        result = $4,
        steps = $5,
        attempt_status = $6,
        last_seen_at = $7,
        end_reason = $8
      WHERE id = $9
      `,
      [
        updates.module_id ?? current.module_id,
        startedAt,
        finalEndedAt,
        finalResult,
        stepsJson,
        finalStatus,
        finalLastSeenAt ? new Date(finalLastSeenAt) : null,
        finalEndReason,
        id,
      ],
    );

    return this.getAttemptById(id);
  }

  public async recordAttemptHeartbeat(
    id: number,
    seenAtIso?: string,
  ): Promise<{ updated: boolean; attempt: Attempt | null }> {
    await this.init();
    await this.endStaleHeartbeatAttempts();
    const utcNow = toUtcIsoString(seenAtIso) || new Date().toISOString();

    const res = await this.pool.query(
      `
      UPDATE attempts
      SET last_seen_at = $1
      WHERE id = $2
        AND (
          LOWER(TRIM(COALESCE(attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
          OR (ended_at IS NULL AND LOWER(TRIM(COALESCE(result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
        )
      `,
      [new Date(utcNow), id],
    );

    const attempt = await this.getAttemptById(id);
    return {
      updated: (res.rowCount ?? 0) > 0,
      attempt,
    };
  }

  public async endStaleHeartbeatAttempts(
    maxIdleMs = 2 * 60 * 1000,
  ): Promise<
    Array<{
      id: number;
      oldStatus: string;
      newStatus: string;
      lastSeenAt: string;
    }>
  > {
    await this.init();
    const cutoffMs = Date.now() - maxIdleMs;
    const nowUtc = new Date().toISOString();

    const candidatesRes = await this.pool.query(
      `
      SELECT id, attempt_status, result, steps, last_seen_at, ended_at
      FROM attempts
      WHERE (
        LOWER(TRIM(COALESCE(attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
        OR (ended_at IS NULL AND LOWER(TRIM(COALESCE(result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
      )
      AND last_seen_at IS NOT NULL
      `,
    );

    const endedList: Array<{
      id: number;
      oldStatus: string;
      newStatus: string;
      lastSeenAt: string;
    }> = [];

    for (const row of candidatesRes.rows) {
      const normalizedSeen = toUtcIsoString(row.last_seen_at);
      if (!normalizedSeen) continue;
      const seenMs = Date.parse(normalizedSeen);
      if (isNaN(seenMs) || seenMs >= cutoffMs) continue;

      let existingPayload: Record<string, any> = {};
      if (row.steps) {
        try {
          const parsed =
            typeof row.steps === "string" ? JSON.parse(row.steps) : row.steps;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            existingPayload = parsed;
          } else if (Array.isArray(parsed)) {
            existingPayload = { steps: parsed };
          }
        } catch {
          existingPayload = {};
        }
      }

      const nextPayload = {
        ...existingPayload,
        attempt_status: "Ended",
        result: "FAIL",
        assessment_result: "FAIL",
        score: 0,
        totalMarks: 0,
        percentage: 0,
        passed: false,
        assessmentStatus: "FAILED",
        completed_at: nowUtc,
        last_seen_at: normalizedSeen,
        end_reason: "timeout",
        summary: {
          ...(existingPayload.summary && typeof existingPayload.summary === "object"
            ? existingPayload.summary
            : {}),
          result: "FAIL",
          score: 0,
          is_passed: false,
        },
      };

      const upd = await this.pool.query(
        `
        UPDATE attempts SET
          attempt_status = 'Ended',
          result = 'FAIL',
          ended_at = $1,
          end_reason = 'timeout',
          steps = $2
        WHERE id = $3
          AND last_seen_at IS NOT NULL
          AND (
            LOWER(TRIM(COALESCE(attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
            OR (ended_at IS NULL AND LOWER(TRIM(COALESCE(result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
          )
        `,
        [new Date(nowUtc), JSON.stringify(nextPayload), row.id],
      );

      if ((upd.rowCount ?? 0) > 0) {
        const oldStatus = row.attempt_status || "Running";
        console.info(
          `[attempts/timeout-sweep] attemptId=${row.id} oldStatus=${oldStatus} newStatus=Ended endReason=timeout lastSeenAt=${normalizedSeen}`,
        );
        endedList.push({
          id: row.id,
          oldStatus,
          newStatus: "Ended",
          lastSeenAt: normalizedSeen,
        });
      }
    }

    return endedList;
  }

  public async deleteAttempt(id: number): Promise<boolean> {
    await this.init();
    await this.pool.query("DELETE FROM object_visits WHERE attempt_id = $1", [
      id,
    ]);
    await this.pool.query(
      "DELETE FROM module_session_entries WHERE attempt_id = $1",
      [id],
    );
    const res = await this.pool.query("DELETE FROM attempts WHERE id = $1", [
      id,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  public async dropAllAttempts(): Promise<boolean> {
    await this.init();
    await this.pool.query("DELETE FROM object_visits");
    await this.pool.query("DELETE FROM module_session_entries");
    await this.pool.query("DELETE FROM attempts");
    return true;
  }

  public async recordObjectVisit(input: {
    attempt_id: number;
    user_id: number;
    module_id: number;
    submodule_id?: string | null;
    object_id: string;
    object_name?: string | null;
    visited_at?: string;
  }): Promise<{
    inserted: boolean;
    visit: ObjectVisit;
    summary: AttemptObjectVisitsSummary;
  }> {
    await this.init();
    const visitedAt = toUtcIsoString(input.visited_at) || new Date().toISOString();
    const cleanObjectName = sanitizeVisitObjectName(
      input.object_name,
      input.object_id,
    );

    const catRes = await this.pool.query(
      `SELECT * FROM equipment_catalog WHERE LOWER(TRIM(object_id)) = LOWER(TRIM($1)) LIMIT 1`,
      [input.object_id],
    );
    const catItem =
      catRes.rows.length > 0
        ? mapEquipmentCatalogRow(catRes.rows[0] as RawEquipmentCatalogRow)
        : null;

    const resolvedSubmodule =
      normalizeSubmoduleId(input.submodule_id, input.module_id) ||
      (catItem && catItem.module_id === input.module_id
        ? catItem.submodule_id
        : null) ||
      getDefaultSubmoduleForModule(input.module_id);

    const insertRes = await this.pool.query(
      `
      INSERT INTO object_visits (
        attempt_id, user_id, module_id, submodule_id, object_id, object_name, visited_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (attempt_id, module_id, object_id) DO NOTHING
      `,
      [
        input.attempt_id,
        input.user_id,
        input.module_id,
        resolvedSubmodule,
        input.object_id,
        cleanObjectName,
        new Date(visitedAt),
      ],
    );

    const rowRes = await this.pool.query(
      `
      SELECT * FROM object_visits
      WHERE attempt_id = $1 AND module_id = $2 AND object_id = $3
      LIMIT 1
      `,
      [input.attempt_id, input.module_id, input.object_id],
    );

    const rawRow = rowRes.rows[0] as RawObjectVisitRow;
    const existingName = sanitizeVisitObjectName(
      rawRow.object_name ?? null,
      String(rawRow.object_id),
    );
    if (
      (!rawRow.submodule_id && resolvedSubmodule) ||
      (!existingName && cleanObjectName)
    ) {
      await this.pool.query(
        `UPDATE object_visits
         SET submodule_id = COALESCE(submodule_id, $1),
             object_name = COALESCE(NULLIF(TRIM(object_name), ''), $2)
         WHERE id = $3`,
        [resolvedSubmodule, cleanObjectName, rawRow.id],
      );
      if (!rawRow.submodule_id && resolvedSubmodule) {
        rawRow.submodule_id = resolvedSubmodule;
      }
      if (!existingName && cleanObjectName) {
        rawRow.object_name = cleanObjectName;
      }
    }

    // Safely backfill/insert Unity-sent equipment name into catalog without overwriting admin-uploaded names
    let resolvedCatalogName =
      catItem?.equipment_name && catItem.equipment_name.trim() !== ""
        ? catItem.equipment_name
        : null;

    if (cleanObjectName) {
      if (!catItem) {
        const effectiveCatalogSub =
          resolvedSubmodule ??
          getDefaultSubmoduleForModule(input.module_id) ??
          `Module_${input.module_id}`;
        const mainModule =
          MAIN_MODULE_NAMES[input.module_id] || `Module ${input.module_id}`;
        const subModuleName =
          getSubmoduleDisplayName(effectiveCatalogSub) || effectiveCatalogSub;
        await this.pool.query(
          `
          INSERT INTO equipment_catalog (
            object_id, equipment_name, module_id, main_module, submodule_id,
            sub_module_name, is_eligible, catalog_version
          ) VALUES ($1, $2, $3, $4, $5, $6, TRUE, 'unity-visit')
          ON CONFLICT (object_id) DO NOTHING
          `,
          [
            input.object_id,
            cleanObjectName,
            input.module_id,
            mainModule,
            effectiveCatalogSub,
            subModuleName,
          ],
        );
        resolvedCatalogName = cleanObjectName;
      } else if (!resolvedCatalogName) {
        await this.pool.query(
          `
          UPDATE equipment_catalog
          SET equipment_name = $1,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $2
            AND (equipment_name IS NULL OR TRIM(equipment_name) = '')
          `,
          [cleanObjectName, catItem.id],
        );
        resolvedCatalogName = cleanObjectName;
      }
    }

    const mapped = mapObjectVisitRow(rawRow);
    const visit = {
      ...mapped,
      equipment_name: resolvedCatalogName,
      display_name:
        mapped.object_name || resolvedCatalogName || String(rawRow.object_id),
    };
    const summary = await this.getObjectVisitsByAttempt(
      input.attempt_id,
      input.module_id,
      resolvedSubmodule ?? undefined,
    );

    return {
      inserted: (insertRes.rowCount ?? 0) > 0,
      visit,
      summary,
    };
  }

  public async getObjectVisitsByAttempt(
    attemptId: number,
    moduleId?: number,
    submoduleId?: string,
  ): Promise<AttemptObjectVisitsSummary> {
    await this.init();
    const [res, catalogRes, syncedSubmodules] = await Promise.all([
      moduleId !== undefined
        ? this.pool.query(
            `SELECT * FROM object_visits WHERE attempt_id = $1 AND module_id = $2 ORDER BY id ASC`,
            [attemptId, moduleId],
          )
        : this.pool.query(
            `SELECT * FROM object_visits WHERE attempt_id = $1 ORDER BY id ASC`,
            [attemptId],
          ),
      this.pool.query(
        `SELECT * FROM equipment_catalog ORDER BY id ASC`,
      ),
      this.getSyncedSubmoduleKeys(),
    ]);
    const catalogItems = (catalogRes.rows as RawEquipmentCatalogRow[]).map(
      mapEquipmentCatalogRow,
    );

    const visits = (res.rows as RawObjectVisitRow[]).map(mapObjectVisitRow);
    return buildAttemptObjectVisitsSummary(
      attemptId,
      visits,
      catalogItems,
      moduleId,
      submoduleId,
      syncedSubmodules,
    );
  }

  public async syncEquipmentCatalog(input: {
    catalog_version: string;
    synced_by?: string | null;
    source?: "admin_ui" | "sync_key" | string | null;
    replace_missing_as_ineligible?: boolean;
    is_complete_sync?: boolean;
    items: Array<{
      object_id: string;
      equipment_name?: string | null;
      module_id: number;
      main_module: string;
      submodule_id: string;
      sub_module_name?: string | null;
      is_eligible: boolean;
    }>;
  }): Promise<{
    catalog_version: string;
    upserted_count: number;
    created_count: number;
    updated_count: number;
    unchanged_count: number;
    marked_ineligible_count: number;
    items_without_name: string[];
    totals_by_submodule: SubmoduleCatalogTotal[];
    sync_log: EquipmentCatalogSyncLog;
  }> {
    await this.init();
    const syncSource = input.source || "admin_ui";
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const existingRes = await client.query("SELECT * FROM equipment_catalog");
      const existingByObj = new Map<string, RawEquipmentCatalogRow>();
      for (const r of existingRes.rows as RawEquipmentCatalogRow[]) {
        existingByObj.set(r.object_id, r);
      }

      const syncedByScope = new Map<string, Set<string>>();
      let upsertedCount = 0;
      let createdCount = 0;
      let updatedCount = 0;
      let unchangedCount = 0;

      for (const item of input.items) {
        const existing = existingByObj.get(item.object_id);
        const hasIncomingName =
          typeof item.equipment_name === "string" &&
          item.equipment_name.trim() !== "";
        const resolvedName = hasIncomingName
          ? item.equipment_name!.trim()
          : (existing?.equipment_name && String(existing.equipment_name).trim() !== ""
              ? String(existing.equipment_name)
              : null);

        const hasIncomingSubName =
          typeof item.sub_module_name === "string" &&
          item.sub_module_name.trim() !== "";
        const resolvedSubName = hasIncomingSubName
          ? item.sub_module_name!.trim()
          : (existing?.sub_module_name &&
              String(existing.sub_module_name).trim() !== ""
              ? String(existing.sub_module_name)
              : null);

        if (!existing) {
          await client.query(
            `
            INSERT INTO equipment_catalog (
              object_id, equipment_name, module_id, main_module, submodule_id, sub_module_name, is_eligible, catalog_version
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            `,
            [
              item.object_id,
              resolvedName,
              item.module_id,
              item.main_module,
              item.submodule_id,
              resolvedSubName,
              Boolean(item.is_eligible),
              input.catalog_version,
            ],
          );
          createdCount += 1;
        } else {
          const isSame =
            (existing.equipment_name ?? null) === resolvedName &&
            Number(existing.module_id) === item.module_id &&
            String(existing.main_module) === item.main_module &&
            String(existing.submodule_id) === item.submodule_id &&
            (existing.sub_module_name ?? null) === resolvedSubName &&
            Boolean(existing.is_eligible) === Boolean(item.is_eligible);

          if (isSame) {
            unchangedCount += 1;
          } else {
            await client.query(
              `
              UPDATE equipment_catalog SET
                equipment_name = $2,
                module_id = $3,
                main_module = $4,
                submodule_id = $5,
                sub_module_name = $6,
                is_eligible = $7,
                catalog_version = $8,
                updated_at = CURRENT_TIMESTAMP
              WHERE object_id = $1
              `,
              [
                item.object_id,
                resolvedName,
                item.module_id,
                item.main_module,
                item.submodule_id,
                resolvedSubName,
                Boolean(item.is_eligible),
                input.catalog_version,
              ],
            );
            updatedCount += 1;
          }
        }
        upsertedCount += 1;

        const scopeKey = `${item.module_id}::${item.submodule_id}`;
        let set = syncedByScope.get(scopeKey);
        if (!set) {
          set = new Set<string>();
          syncedByScope.set(scopeKey, set);
        }
        set.add(item.object_id);
      }

      let markedIneligibleCount = 0;
      if (input.replace_missing_as_ineligible) {
        for (const [scopeKey, syncedIds] of syncedByScope.entries()) {
          const [modStr, subId] = scopeKey.split("::");
          const modId = Number(modStr);
          const idArray = Array.from(syncedIds);
          const upd = await client.query(
            `
            UPDATE equipment_catalog
            SET is_eligible = FALSE, catalog_version = $1, updated_at = CURRENT_TIMESTAMP
            WHERE module_id = $2 AND submodule_id = $3 AND is_eligible = TRUE AND NOT (object_id = ANY($4::text[]))
            `,
            [input.catalog_version, modId, subId, idArray],
          );
          markedIneligibleCount += upd.rowCount ?? 0;
        }
      }

      const allRes = await client.query(
        "SELECT * FROM equipment_catalog ORDER BY id ASC",
      );
      const allCatalog = (allRes.rows as RawEquipmentCatalogRow[]).map(
        mapEquipmentCatalogRow,
      );
      const eligibleItemsCount = allCatalog.filter((c) => c.is_eligible).length;

      if (input.is_complete_sync !== false) {
        const scopeTotals = computeTotalsBySubmodule(allCatalog);
        const scopeTotalMap = new Map(
          scopeTotals.map((t) => [makeSubmoduleSyncKey(t.module_id, t.submodule_id), t]),
        );
        for (const scopeKey of syncedByScope.keys()) {
          const [modStr, subId] = scopeKey.split("::");
          const modId = Number(modStr);
          const stat = scopeTotalMap.get(makeSubmoduleSyncKey(modId, subId));
          const firstItem = input.items.find(
            (x) => x.module_id === modId && x.submodule_id === subId,
          );
          await client.query(
            `
            INSERT INTO equipment_catalog_submodule_syncs (
              module_id, main_module, submodule_id, catalog_version, synced_by, total_items, eligible_items
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (module_id, submodule_id) DO UPDATE SET
              main_module = EXCLUDED.main_module,
              catalog_version = EXCLUDED.catalog_version,
              synced_at = CURRENT_TIMESTAMP,
              synced_by = EXCLUDED.synced_by,
              total_items = EXCLUDED.total_items,
              eligible_items = EXCLUDED.eligible_items
            `,
            [
              modId,
              stat?.main_module || firstItem?.main_module || `Module ${modId}`,
              subId,
              input.catalog_version,
              input.synced_by ?? null,
              stat?.total_count ?? 0,
              stat?.eligible_count ?? 0,
            ],
          );
        }
      }

      const syncedSubmodules = await this.getSyncedSubmoduleKeys(client);
      const syncedObjectIds = new Set(input.items.map((x) => x.object_id));
      const itemsWithoutName = allCatalog
        .filter(
          (i) =>
            syncedObjectIds.has(i.object_id) &&
            (!i.equipment_name || i.equipment_name.trim() === ""),
        )
        .map((i) => i.object_id);

      const logRes = await client.query(
        `
        INSERT INTO equipment_catalog_sync_logs (
          catalog_version, synced_by, source, total_items, eligible_items,
          created_count, updated_count, unchanged_count, marked_ineligible_count
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING *
        `,
        [
          input.catalog_version,
          input.synced_by ?? null,
          syncSource,
          allCatalog.length,
          eligibleItemsCount,
          createdCount,
          updatedCount,
          unchangedCount,
          markedIneligibleCount,
        ],
      );

      await client.query("COMMIT");

      return {
        catalog_version: input.catalog_version,
        upserted_count: upsertedCount,
        created_count: createdCount,
        updated_count: updatedCount,
        unchanged_count: unchangedCount,
        marked_ineligible_count: markedIneligibleCount,
        items_without_name: itemsWithoutName,
        totals_by_submodule: computeTotalsBySubmodule(
          allCatalog,
          syncedSubmodules,
        ),
        sync_log: mapEquipmentCatalogSyncLogRow(
          logRes.rows[0] as RawEquipmentCatalogSyncLogRow,
        ),
      };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  public async getEquipmentCatalog(filters?: {
    module_id?: number;
    submodule_id?: string;
    eligible_only?: boolean;
  }): Promise<{
    items: EquipmentCatalogItem[];
    totals_by_submodule: SubmoduleCatalogTotal[];
    catalog_version: string | null;
    latest_sync: EquipmentCatalogSyncLog | null;
    sync_logs: EquipmentCatalogSyncLog[];
  }> {
    await this.init();
    const res = await this.pool.query(
      "SELECT * FROM equipment_catalog ORDER BY module_id ASC, submodule_id ASC, id ASC",
    );
    const allItems = (res.rows as RawEquipmentCatalogRow[]).map(
      mapEquipmentCatalogRow,
    );

    const normSub = filters?.submodule_id
      ? normalizeSubmoduleId(filters.submodule_id, filters.module_id)
      : null;

    const filtered = allItems.filter((item) => {
      if (filters?.module_id !== undefined && item.module_id !== filters.module_id) {
        return false;
      }
      if (
        normSub &&
        item.submodule_id.toLowerCase() !== normSub.toLowerCase()
      ) {
        return false;
      }
      if (filters?.eligible_only && !item.is_eligible) {
        return false;
      }
      return true;
    });

    const logRes = await this.pool.query(
      "SELECT * FROM equipment_catalog_sync_logs ORDER BY id DESC LIMIT 10",
    );
    const syncLogs = (logRes.rows as RawEquipmentCatalogSyncLogRow[]).map(
      mapEquipmentCatalogSyncLogRow,
    );
    const latestSync = syncLogs.length > 0 ? syncLogs[0] : null;

    const syncedSubmodules = await this.getSyncedSubmoduleKeys();

    return {
      items: filtered,
      totals_by_submodule: computeTotalsBySubmodule(
        allItems,
        syncedSubmodules,
      ),
      catalog_version: latestSync?.catalog_version ?? null,
      latest_sync: latestSync,
      sync_logs: syncLogs,
    };
  }

  public async upsertModuleSessionEntry(input: {
    entry_id: string;
    user_id: number;
    attempt_id: number;
    module_id: number | null;
    main_module: string;
    sub_module: string;
    entry_sequence: number;
    entry_timestamp_utc: string;
    exit_timestamp_utc?: string | null;
    duration_seconds?: number | null;
    is_open: boolean;
    closed_reason?: string | null;
  }): Promise<{
    created: boolean;
    conflict?: boolean;
    conflict_reason?: string;
    entry: ModuleSessionEntry;
  }> {
    await this.init();

    const existingRes = await this.pool.query(
      "SELECT * FROM module_session_entries WHERE entry_id = $1 LIMIT 1",
      [input.entry_id],
    );

    if (existingRes.rows.length === 0) {
      const ins = await this.pool.query(
        `
        INSERT INTO module_session_entries (
          entry_id, user_id, attempt_id, module_id, main_module, sub_module,
          entry_sequence, entry_timestamp_utc, exit_timestamp_utc, duration_seconds,
          is_open, closed_reason
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        RETURNING *
        `,
        [
          input.entry_id,
          input.user_id,
          input.attempt_id,
          input.module_id,
          input.main_module,
          input.sub_module,
          input.entry_sequence,
          input.entry_timestamp_utc,
          input.exit_timestamp_utc ?? null,
          typeof input.duration_seconds === "number"
            ? input.duration_seconds
            : null,
          Boolean(input.is_open),
          input.closed_reason ?? null,
        ],
      );
      return {
        created: true,
        entry: mapModuleSessionEntryRow(
          ins.rows[0] as RawModuleSessionEntryRow,
        ),
      };
    }

    const existing = mapModuleSessionEntryRow(
      existingRes.rows[0] as RawModuleSessionEntryRow,
    );

    if (
      existing.attempt_id !== input.attempt_id ||
      existing.user_id !== input.user_id
    ) {
      return {
        created: false,
        conflict: true,
        conflict_reason: `Conflict: entry_id "${input.entry_id}" already belongs to attempt_id=${existing.attempt_id}, user_id=${existing.user_id}`,
        entry: existing,
      };
    }

    const incomingClosedValid =
      !input.is_open &&
      Boolean(input.exit_timestamp_utc && input.exit_timestamp_utc.trim()) &&
      typeof input.duration_seconds === "number" &&
      Number.isFinite(input.duration_seconds) &&
      input.duration_seconds >= 0;

    if (isValidClosedModuleSession(existing) && !incomingClosedValid) {
      return { created: false, entry: existing };
    }

    const upd = await this.pool.query(
      `
      UPDATE module_session_entries SET
        module_id = $1,
        main_module = $2,
        sub_module = $3,
        entry_sequence = $4,
        entry_timestamp_utc = $5,
        exit_timestamp_utc = $6,
        duration_seconds = $7,
        is_open = $8,
        closed_reason = $9,
        updated_at = CURRENT_TIMESTAMP
      WHERE entry_id = $10
      RETURNING *
      `,
      [
        input.module_id ?? existing.module_id,
        input.main_module,
        input.sub_module,
        input.entry_sequence,
        input.entry_timestamp_utc,
        input.exit_timestamp_utc !== undefined
          ? input.exit_timestamp_utc
          : existing.exit_timestamp_utc,
        input.duration_seconds !== undefined
          ? input.duration_seconds
          : existing.duration_seconds,
        Boolean(input.is_open),
        input.closed_reason !== undefined
          ? input.closed_reason
          : existing.closed_reason,
        input.entry_id,
      ],
    );

    return {
      created: false,
      entry: mapModuleSessionEntryRow(
        upd.rows[0] as RawModuleSessionEntryRow,
      ),
    };
  }

  public async getModuleSessionEntries(filters: {
    user_id?: number;
    attempt_id?: number;
    module_id?: number;
    sub_module?: string;
  }): Promise<{
    entries: ModuleSessionEntry[];
    modules: ModuleSessionSummary[];
  }> {
    await this.init();
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (filters.user_id !== undefined) {
      conditions.push(`user_id = $${idx++}`);
      params.push(filters.user_id);
    }
    if (filters.attempt_id !== undefined) {
      conditions.push(`attempt_id = $${idx++}`);
      params.push(filters.attempt_id);
    }

    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const res = await this.pool.query(
      `SELECT * FROM module_session_entries ${whereSql} ORDER BY attempt_id ASC, entry_sequence ASC, id ASC`,
      params,
    );

    const entries = filterModuleSessionEntries(
      (res.rows as RawModuleSessionEntryRow[]).map(mapModuleSessionEntryRow),
      filters,
    );
    return {
      entries,
      modules: summarizeModuleSessions(entries),
    };
  }

  public async checkPasswordResetRateLimit(
    email: string,
  ): Promise<{ allowed: boolean; retryAfterSeconds?: number; reason?: string }> {
    await this.init();
    const cleanEmail = email.toLowerCase().trim();

    // 1. Check 60-second cooldown
    const recent = await this.pool.query(
      "SELECT created_at FROM password_reset_otps WHERE LOWER(email) = LOWER($1) ORDER BY id DESC LIMIT 1",
      [cleanEmail],
    );

    if (recent.rows[0]?.created_at) {
      const lastTime = new Date(recent.rows[0].created_at).getTime();
      const elapsedSec = (Date.now() - lastTime) / 1000;
      if (elapsedSec < 60) {
        const retryAfter = Math.max(1, Math.ceil(60 - elapsedSec));
        return {
          allowed: false,
          retryAfterSeconds: retryAfter,
          reason: `Please wait ${retryAfter} seconds before requesting a new verification code.`,
        };
      }
    }

    // 2. Check max 3 requests in the last 15 minutes
    const countRes = await this.pool.query(
      "SELECT COUNT(*) as count FROM password_reset_otps WHERE LOWER(email) = LOWER($1) AND created_at > (NOW() - INTERVAL '15 minutes')",
      [cleanEmail],
    );

    const count = parseInt(countRes.rows[0]?.count || "0", 10);
    if (count >= 3) {
      return {
        allowed: false,
        retryAfterSeconds: 900,
        reason:
          "Too many password reset requests. For security, please wait 15 minutes before requesting again.",
      };
    }

    return { allowed: true };
  }

  public async createPasswordResetOtp(
    email: string,
    otpHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.init();
    const cleanEmail = email.toLowerCase().trim();

    await this.pool.query(
      "UPDATE password_reset_otps SET used = TRUE WHERE LOWER(email) = LOWER($1) AND used = FALSE",
      [cleanEmail],
    );

    await this.pool.query(
      "INSERT INTO password_reset_otps (email, otp, otp_hash, attempts, max_attempts, expires_at, used, reset_token_used) VALUES ($1, '', $2, 0, 5, $3, FALSE, FALSE)",
      [cleanEmail, otpHash, expiresAt],
    );
  }

  public async verifyOtpAndGenerateResetToken(
    email: string,
    otpHash: string,
    resetTokenHash: string,
    resetTokenExpiresAt: Date,
  ): Promise<{ success: boolean; error?: string; remainingAttempts?: number }> {
    await this.init();
    const cleanEmail = email.toLowerCase().trim();

    const res = await this.pool.query(
      "SELECT id, otp_hash, attempts, max_attempts, expires_at, used FROM password_reset_otps WHERE LOWER(email) = LOWER($1) AND used = FALSE ORDER BY id DESC LIMIT 1",
      [cleanEmail],
    );

    const row = res.rows[0];
    if (!row) {
      return {
        success: false,
        error: "No active verification code found. Please request a new code.",
      };
    }

    // Check expiration
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await this.pool.query(
        "UPDATE password_reset_otps SET used = TRUE WHERE id = $1",
        [row.id],
      );
      return {
        success: false,
        error: "This verification code has expired. Please request a new one.",
      };
    }

    // Check max attempts
    const attempts = row.attempts || 0;
    const maxAttempts = row.max_attempts || 5;

    if (attempts >= maxAttempts) {
      await this.pool.query(
        "UPDATE password_reset_otps SET used = TRUE WHERE id = $1",
        [row.id],
      );
      return {
        success: false,
        error:
          "Maximum verification attempts exceeded. This code has been invalidated for security. Please request a new code.",
        remainingAttempts: 0,
      };
    }

    // Check hash match
    if (row.otp_hash !== otpHash) {
      const newAttempts = attempts + 1;
      const remaining = Math.max(0, maxAttempts - newAttempts);

      if (newAttempts >= maxAttempts) {
        await this.pool.query(
          "UPDATE password_reset_otps SET attempts = $1, used = TRUE WHERE id = $2",
          [newAttempts, row.id],
        );
        return {
          success: false,
          error:
            "Maximum verification attempts exceeded. For your security, this verification code has been permanently invalidated. Please request a new code.",
          remainingAttempts: 0,
        };
      }

      await this.pool.query(
        "UPDATE password_reset_otps SET attempts = $1 WHERE id = $2",
        [newAttempts, row.id],
      );

      return {
        success: false,
        error: `Incorrect verification code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining before the code is burned.`,
        remainingAttempts: remaining,
      };
    }

    // SUCCESS: Burn OTP and generate reset token
    await this.pool.query(
      "UPDATE password_reset_otps SET used = TRUE, reset_token_hash = $1, reset_token_expires_at = $2, reset_token_used = FALSE WHERE id = $3",
      [resetTokenHash, resetTokenExpiresAt, row.id],
    );

    return { success: true };
  }

  public async verifyAndConsumeResetToken(
    email: string,
    resetTokenHash: string,
  ): Promise<boolean> {
    await this.init();
    const cleanEmail = email.toLowerCase().trim();

    const res = await this.pool.query(
      "SELECT id FROM password_reset_otps WHERE LOWER(email) = LOWER($1) AND reset_token_hash = $2 AND reset_token_used = FALSE AND reset_token_expires_at > NOW() ORDER BY id DESC LIMIT 1",
      [cleanEmail, resetTokenHash],
    );

    if (!res.rows[0]) return false;

    await this.pool.query(
      "UPDATE password_reset_otps SET reset_token_used = TRUE WHERE id = $1",
      [res.rows[0].id],
    );
    return true;
  }

  // ----------------- QUESTIONNAIRE CRUD -----------------

  public async getAllQuestions(options?: {
    activeOnly?: boolean;
    moduleId?: number | null;
    submoduleId?: string | null;
    language?: "en" | "hi";
  }): Promise<Question[]> {
    await this.init();
    const conditions: string[] = [];
    const params: any[] = [];

    if (options?.activeOnly) {
      conditions.push("is_active = TRUE");
    }
    if (options?.moduleId !== undefined && options?.moduleId !== null) {
      params.push(options.moduleId);
      conditions.push(`(module_id = $${params.length} OR module_id IS NULL)`);
    }
    if (options?.submoduleId !== undefined && options?.submoduleId !== null) {
      params.push(options.submoduleId);
      conditions.push(
        `(submodule_id = $${params.length} OR submodule_id IS NULL)`,
      );
    }
    if (options?.language) {
      params.push(options.language);
      conditions.push(`language = $${params.length}`);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const res = await this.pool.query(
      `SELECT * FROM questions ${whereClause} ORDER BY id ASC`,
      params,
    );
    return res.rows.map((r) => mapQuestionRow(r as RawQuestionRow));
  }

  public async getQuestionById(id: number): Promise<Question | null> {
    await this.init();
    const res = await this.pool.query("SELECT * FROM questions WHERE id = $1", [
      id,
    ]);
    return res.rows[0]
      ? mapQuestionRow(res.rows[0] as RawQuestionRow)
      : null;
  }

  public async createQuestion(data: CreateQuestionInput): Promise<Question> {
    await this.init();
    const res = await this.pool.query(
      `
      INSERT INTO questions (
        question_text, option_a, option_b, option_c, option_d,
        correct_option, language, module_id, submodule_id, is_active, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
      RETURNING *
      `,
      [
        data.question_text.trim(),
        data.option_a.trim(),
        data.option_b.trim(),
        data.option_c.trim(),
        data.option_d.trim(),
        data.correct_option,
        data.language === "hi" ? "hi" : "en",
        data.module_id ?? null,
        data.submodule_id ?? null,
        data.is_active !== false,
      ],
    );
    return mapQuestionRow(res.rows[0] as RawQuestionRow);
  }

  public async updateQuestion(
    id: number,
    updates: Partial<CreateQuestionInput>,
  ): Promise<Question | null> {
    await this.init();
    const current = await this.getQuestionById(id);
    if (!current) return null;

    const res = await this.pool.query(
      `
      UPDATE questions SET
        question_text = $1,
        option_a = $2,
        option_b = $3,
        option_c = $4,
        option_d = $5,
        correct_option = $6,
        language = $7,
        module_id = $8,
        submodule_id = $9,
        is_active = $10,
        updated_at = NOW()
      WHERE id = $11
      RETURNING *
      `,
      [
        (updates.question_text ?? current.question_text).trim(),
        (updates.option_a ?? current.option_a).trim(),
        (updates.option_b ?? current.option_b).trim(),
        (updates.option_c ?? current.option_c).trim(),
        (updates.option_d ?? current.option_d).trim(),
        updates.correct_option ?? current.correct_option,
        updates.language ?? current.language,
        updates.module_id !== undefined ? updates.module_id : current.module_id,
        updates.submodule_id !== undefined
          ? updates.submodule_id
          : (current.submodule_id ?? null),
        updates.is_active !== undefined ? updates.is_active : current.is_active,
        id,
      ],
    );
    return res.rows[0]
      ? mapQuestionRow(res.rows[0] as RawQuestionRow)
      : null;
  }

  public async deleteQuestion(id: number): Promise<boolean> {
    await this.init();
    const res = await this.pool.query("DELETE FROM questions WHERE id = $1", [
      id,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  public async getAllQuestionnaireResults(filters?: {
    userId?: number;
    moduleId?: number | null;
  }): Promise<QuestionnaireResult[]> {
    await this.init();
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters?.userId !== undefined) {
      params.push(filters.userId);
      conditions.push(`r.user_id = $${params.length}`);
    }
    if (filters?.moduleId !== undefined && filters?.moduleId !== null) {
      params.push(filters.moduleId);
      conditions.push(`r.module_id = $${params.length}`);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const res = await this.pool.query(
      `
      SELECT r.*, u.email as user_email, u.name as user_name
      FROM questionnaire_results r
      LEFT JOIN users u ON r.user_id = u.id
      ${whereClause}
      ORDER BY r.submitted_at DESC, r.id DESC
      `,
      params,
    );
    return res.rows.map((r) =>
      mapQuestionnaireResultRow(r as RawQuestionnaireResultRow),
    );
  }

  public async getQuestionnaireResultByIdempotencyKey(
    key: string,
  ): Promise<QuestionnaireResult | null> {
    await this.init();
    const res = await this.pool.query(
      `
      SELECT r.*, u.email as user_email, u.name as user_name
      FROM questionnaire_results r
      LEFT JOIN users u ON r.user_id = u.id
      WHERE r.idempotency_key = $1
      LIMIT 1
      `,
      [key],
    );
    return res.rows[0]
      ? mapQuestionnaireResultRow(res.rows[0] as RawQuestionnaireResultRow)
      : null;
  }

  public async getQuestionnaireResultByAttemptId(
    attemptId: number,
  ): Promise<QuestionnaireResult | null> {
    await this.init();
    const res = await this.pool.query(
      `
      SELECT r.*, u.email as user_email, u.name as user_name
      FROM questionnaire_results r
      LEFT JOIN users u ON r.user_id = u.id
      WHERE r.attempt_id = $1
      ORDER BY r.id DESC
      LIMIT 1
      `,
      [attemptId],
    );
    return res.rows[0]
      ? mapQuestionnaireResultRow(res.rows[0] as RawQuestionnaireResultRow)
      : null;
  }

  public async createQuestionnaireResult(
    data: CreateQuestionnaireResultInput,
  ): Promise<QuestionnaireResult> {
    await this.init();
    const submittedAt = data.submitted_at
      ? new Date(data.submitted_at)
      : new Date();
    const percentage =
      data.score_percentage ??
      (data.total_questions > 0
        ? Math.round((data.correct_answers / data.total_questions) * 1000) / 10
        : 0);

    try {
      const insertRes = await this.pool.query(
        `
        INSERT INTO questionnaire_results (
          user_id, module_id, attempt_id, idempotency_key,
          correct_answers, total_questions, score_percentage, answers, submitted_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id
        `,
        [
          data.user_id,
          data.module_id ?? null,
          data.attempt_id ?? null,
          data.idempotency_key ?? null,
          data.correct_answers,
          data.total_questions,
          percentage,
          JSON.stringify(data.answers || []),
          submittedAt,
        ],
      );

      const newId = insertRes.rows[0].id;
      const res = await this.pool.query(
        `
        SELECT r.*, u.email as user_email, u.name as user_name
        FROM questionnaire_results r
        LEFT JOIN users u ON r.user_id = u.id
        WHERE r.id = $1
        `,
        [newId],
      );
      return mapQuestionnaireResultRow(
        res.rows[0] as RawQuestionnaireResultRow,
      );
    } catch (err: any) {
      if (err?.code === "23505" && data.idempotency_key) {
        const existing = await this.getQuestionnaireResultByIdempotencyKey(
          data.idempotency_key,
        );
        if (existing) return existing;
      }
      throw err;
    }
  }

  public async deleteQuestionnaireResult(id: number): Promise<boolean> {
    await this.init();
    const res = await this.pool.query(
      "DELETE FROM questionnaire_results WHERE id = $1",
      [id],
    );
    return (res.rowCount ?? 0) > 0;
  }

  public async close(): Promise<void> {
    global._pgPools?.delete(this.poolKey);
    global._pgInitPromises?.delete(this.poolKey);
    global._pgSchemaReady?.delete(this.poolKey);
    global._pgLastSweepMs?.delete(this.poolKey);
    await this.pool.end();
  }
}
