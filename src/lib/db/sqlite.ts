import Database from "better-sqlite3";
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
  PaginatedResult,
  UsersListStats,
  DashboardSummaryStats,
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
  build7DayBuckets,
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

const SQLITE_SCHEMA_VERSION = "2027_01_perf_indexes_v1";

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

export class SqliteAdapter implements DatabaseAdapter {
  readonly dialect = "sqlite" as const;
  private db: Database.Database | null = null;
  private filePath: string;
  private schemaInitialized = false;
  private lastSweepMs = 0;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private getDb(): Database.Database {
    if (!this.db) {
      this.db = new Database(this.filePath);
      this.db.pragma("journal_mode = WAL");
      this.db.pragma("foreign_keys = ON");
      this.ensureSchemaOnce();
    }
    return this.db;
  }

  public async init(): Promise<void> {
    const alreadyOpen = Boolean(this.db);
    this.getDb();
    if (alreadyOpen && !this.schemaInitialized) {
      this.ensureSchemaOnce();
    }
  }

  private ensureSchemaOnce(): void {
    if (!this.db || this.schemaInitialized) return;
    try {
      const row = this.db
        .prepare(
          `SELECT version FROM schema_metadata WHERE key = 'schema_version' LIMIT 1`,
        )
        .get() as { version?: string } | undefined;
      if (row?.version === SQLITE_SCHEMA_VERSION) {
        this.schemaInitialized = true;
        return;
      }
    } catch {
      // schema_metadata does not exist yet
    }
    this.initSchema();
    this.schemaInitialized = true;
  }

  private initSchema(): void {
    if (!this.db) return;

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL DEFAULT 'password123',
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

      CREATE TABLE IF NOT EXISTS attempts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        attempt_number INTEGER DEFAULT 1,
        user_id INTEGER NOT NULL,
        module_id INTEGER NOT NULL,
        started_at DATETIME,
        ended_at DATETIME,
        result VARCHAR DEFAULT 'Yet To Attempt',
        steps JSON DEFAULT '[]',
        attempt_status VARCHAR DEFAULT 'Completed',
        last_seen_at DATETIME DEFAULT NULL,
        end_reason TEXT DEFAULT NULL
      );

      CREATE TABLE IF NOT EXISTS password_reset_otps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL,
        otp TEXT,
        otp_hash TEXT NOT NULL DEFAULT '',
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at DATETIME NOT NULL,
        used BOOLEAN NOT NULL DEFAULT 0,
        reset_token_hash TEXT,
        reset_token_expires_at DATETIME,
        reset_token_used BOOLEAN NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        question_text TEXT NOT NULL,
        option_a TEXT NOT NULL,
        option_b TEXT NOT NULL,
        option_c TEXT NOT NULL,
        option_d TEXT NOT NULL,
        correct_option TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        module_id INTEGER DEFAULT NULL,
        submodule_id TEXT DEFAULT NULL,
        is_active BOOLEAN NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT (datetime('now')),
        updated_at DATETIME DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS questionnaire_results (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        module_id INTEGER DEFAULT NULL,
        attempt_id INTEGER DEFAULT NULL,
        idempotency_key TEXT DEFAULT NULL,
        correct_answers INTEGER NOT NULL,
        total_questions INTEGER NOT NULL,
        score_percentage REAL NOT NULL,
        answers JSON DEFAULT '[]',
        submitted_at DATETIME DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS object_visits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        attempt_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        module_id INTEGER NOT NULL,
        submodule_id TEXT DEFAULT NULL,
        object_id TEXT NOT NULL,
        object_name TEXT DEFAULT NULL,
        visited_at DATETIME NOT NULL,
        UNIQUE(attempt_id, module_id, object_id)
      );

      CREATE INDEX IF NOT EXISTS idx_object_visits_attempt_module
        ON object_visits(attempt_id, module_id);

      CREATE TABLE IF NOT EXISTS equipment_catalog (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        object_id TEXT NOT NULL UNIQUE,
        equipment_name TEXT DEFAULT NULL,
        module_id INTEGER NOT NULL,
        main_module TEXT NOT NULL,
        submodule_id TEXT NOT NULL,
        sub_module_name TEXT DEFAULT NULL,
        is_eligible BOOLEAN NOT NULL DEFAULT 1,
        catalog_version TEXT DEFAULT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_equipment_catalog_mod_sub_elig
        ON equipment_catalog(module_id, submodule_id, is_eligible);

      CREATE INDEX IF NOT EXISTS idx_equipment_catalog_object_id
        ON equipment_catalog(object_id);

      CREATE TABLE IF NOT EXISTS equipment_catalog_sync_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        catalog_version TEXT NOT NULL,
        synced_at DATETIME NOT NULL,
        synced_by TEXT DEFAULT NULL,
        source TEXT DEFAULT 'admin_ui',
        total_items INTEGER NOT NULL,
        eligible_items INTEGER NOT NULL,
        created_count INTEGER NOT NULL DEFAULT 0,
        updated_count INTEGER NOT NULL DEFAULT 0,
        unchanged_count INTEGER NOT NULL DEFAULT 0,
        marked_ineligible_count INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS equipment_catalog_submodule_syncs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        module_id INTEGER NOT NULL,
        main_module TEXT NOT NULL,
        submodule_id TEXT NOT NULL,
        catalog_version TEXT NOT NULL,
        synced_at DATETIME NOT NULL,
        synced_by TEXT DEFAULT NULL,
        total_items INTEGER NOT NULL DEFAULT 0,
        eligible_items INTEGER NOT NULL DEFAULT 0,
        UNIQUE(module_id, submodule_id)
      );

      CREATE TABLE IF NOT EXISTS module_session_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_id TEXT NOT NULL UNIQUE,
        user_id INTEGER NOT NULL,
        attempt_id INTEGER NOT NULL,
        module_id INTEGER DEFAULT NULL,
        main_module TEXT NOT NULL,
        sub_module TEXT NOT NULL,
        entry_sequence INTEGER NOT NULL,
        entry_timestamp_utc TEXT NOT NULL,
        exit_timestamp_utc TEXT DEFAULT NULL,
        duration_seconds REAL DEFAULT NULL,
        is_open BOOLEAN NOT NULL DEFAULT 0,
        closed_reason TEXT DEFAULT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_mse_attempt_id
        ON module_session_entries(attempt_id);

      CREATE INDEX IF NOT EXISTS idx_mse_attempt_user
        ON module_session_entries(attempt_id, user_id);

      CREATE INDEX IF NOT EXISTS idx_mse_attempt_mod_sub
        ON module_session_entries(attempt_id, main_module, sub_module);

      CREATE INDEX IF NOT EXISTS idx_mse_user_mod_sub
        ON module_session_entries(user_id, main_module, sub_module);

      CREATE INDEX IF NOT EXISTS idx_users_email
        ON users(email);

      CREATE INDEX IF NOT EXISTS idx_users_lower_email
        ON users(LOWER(email));

      CREATE INDEX IF NOT EXISTS idx_attempts_user_id
        ON attempts(user_id);

      CREATE INDEX IF NOT EXISTS idx_attempts_started_at
        ON attempts(started_at);

      CREATE INDEX IF NOT EXISTS idx_attempts_user_started
        ON attempts(user_id, started_at);

      CREATE INDEX IF NOT EXISTS idx_object_visits_attempt_id
        ON object_visits(attempt_id);

      CREATE INDEX IF NOT EXISTS idx_questionnaire_results_user_submitted
        ON questionnaire_results(user_id, submitted_at);

      CREATE TABLE IF NOT EXISTS schema_metadata (
        key TEXT PRIMARY KEY,
        version TEXT NOT NULL,
        updated_at DATETIME NOT NULL
      );
    `);

    // Ensure object_visits table has submodule_id column
    const visitColRows = this.db
      .prepare("PRAGMA table_info(object_visits)")
      .all() as Array<{ name: string }>;
    const visitCols = new Set(visitColRows.map((c) => c.name));
    if (!visitCols.has("submodule_id")) {
      try {
        this.db.exec(
          "ALTER TABLE object_visits ADD COLUMN submodule_id TEXT DEFAULT NULL",
        );
      } catch {
        // Column may already exist
      }
    }
    if (!visitCols.has("object_name")) {
      try {
        this.db.exec(
          "ALTER TABLE object_visits ADD COLUMN object_name TEXT DEFAULT NULL",
        );
      } catch {
        // Column may already exist
      }
    }
    this.db.exec(
      "CREATE INDEX IF NOT EXISTS idx_object_visits_attempt_mod_sub ON object_visits(attempt_id, module_id, submodule_id)",
    );

    // Ensure columns exist on legacy tables
    const userCols = this.getUserColumns();
    const requiredCols: string[] = [
      ...ALL_MODULE_PERMISSION_FIELDS,
      "name",
      "division",
      "designation",
    ];

    for (const col of requiredCols) {
      if (!userCols.has(col)) {
        try {
          const isProfileCol = ["name", "division", "designation"].includes(col);
          const defaultVal = isProfileCol ? "DEFAULT NULL" : "NOT NULL DEFAULT 1";
          const colType = isProfileCol ? "TEXT" : "BOOLEAN";
          this.db.exec(
            `ALTER TABLE users ADD COLUMN ${col} ${colType} ${defaultVal}`,
          );
        } catch {
          // Column may already exist
        }
      }
    }

    // Ensure OTP table has security columns
    const otpCols = this.getOtpColumns();
    const requiredOtpCols: Array<{ name: string; type: string }> = [
      { name: "otp_hash", type: "TEXT NOT NULL DEFAULT ''" },
      { name: "attempts", type: "INTEGER NOT NULL DEFAULT 0" },
      { name: "max_attempts", type: "INTEGER NOT NULL DEFAULT 5" },
      { name: "reset_token_hash", type: "TEXT" },
      { name: "reset_token_expires_at", type: "DATETIME" },
      { name: "reset_token_used", type: "BOOLEAN NOT NULL DEFAULT 0" },
    ];

    for (const col of requiredOtpCols) {
      if (!otpCols.has(col.name)) {
        try {
          this.db.exec(
            `ALTER TABLE password_reset_otps ADD COLUMN ${col.name} ${col.type}`,
          );
        } catch {
          // Column may already exist
        }
      }
    }

    // Ensure questions table has language column
    const questionCols = this.getQuestionColumns();
    if (!questionCols.has("language")) {
      try {
        this.db.exec(
          "ALTER TABLE questions ADD COLUMN language TEXT NOT NULL DEFAULT 'en'",
        );
      } catch {
        // Column may already exist
      }
    }
    if (!questionCols.has("submodule_id")) {
      try {
        this.db.exec(
          "ALTER TABLE questions ADD COLUMN submodule_id TEXT DEFAULT NULL",
        );
      } catch {
        // Column may already exist
      }
    }

    // Ensure questionnaire_results table has attempt_id and idempotency_key columns
    const resultColRows = this.db
      .prepare("PRAGMA table_info(questionnaire_results)")
      .all() as Array<{ name: string }>;
    const resultCols = new Set(resultColRows.map((c) => c.name));
    if (!resultCols.has("attempt_id")) {
      try {
        this.db.exec(
          "ALTER TABLE questionnaire_results ADD COLUMN attempt_id INTEGER DEFAULT NULL",
        );
      } catch {
        // Column may already exist
      }
    }
    if (!resultCols.has("idempotency_key")) {
      try {
        this.db.exec(
          "ALTER TABLE questionnaire_results ADD COLUMN idempotency_key TEXT DEFAULT NULL",
        );
      } catch {
        // Column may already exist
      }
    }
    try {
      this.db.exec(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_questionnaire_results_idempotency ON questionnaire_results(idempotency_key) WHERE idempotency_key IS NOT NULL",
      );
      this.db.exec(
        "CREATE INDEX IF NOT EXISTS idx_questionnaire_results_attempt_id ON questionnaire_results(attempt_id)",
      );
    } catch {
      // Index may already exist
    }

    // Ensure attempts table has last_seen_at and end_reason columns (SQLite lacks ADD COLUMN IF NOT EXISTS)
    const attemptCols = this.getAttemptColumns();
    if (!attemptCols.has("last_seen_at")) {
      this.db.exec(
        "ALTER TABLE attempts ADD COLUMN last_seen_at DATETIME DEFAULT NULL",
      );
    }
    if (!attemptCols.has("end_reason")) {
      this.db.exec(
        "ALTER TABLE attempts ADD COLUMN end_reason TEXT DEFAULT NULL",
      );
    }
    this.db.exec(
      "CREATE INDEX IF NOT EXISTS idx_attempts_running_last_seen ON attempts(attempt_status, last_seen_at)",
    );

    // Ensure equipment_catalog & sync_logs have new columns on legacy DBs
    const catColRows = this.db
      .prepare("PRAGMA table_info(equipment_catalog)")
      .all() as Array<{ name: string }>;
    const catCols = new Set(catColRows.map((c) => c.name));
    if (!catCols.has("sub_module_name")) {
      try {
        this.db.exec(
          "ALTER TABLE equipment_catalog ADD COLUMN sub_module_name TEXT DEFAULT NULL",
        );
      } catch {
        // Column may already exist
      }
    }

    const syncLogColRows = this.db
      .prepare("PRAGMA table_info(equipment_catalog_sync_logs)")
      .all() as Array<{ name: string }>;
    const syncLogCols = new Set(syncLogColRows.map((c) => c.name));
    for (const [col, def] of [
      ["source", "TEXT DEFAULT 'admin_ui'"],
      ["created_count", "INTEGER NOT NULL DEFAULT 0"],
      ["updated_count", "INTEGER NOT NULL DEFAULT 0"],
      ["unchanged_count", "INTEGER NOT NULL DEFAULT 0"],
      ["marked_ineligible_count", "INTEGER NOT NULL DEFAULT 0"],
    ]) {
      if (!syncLogCols.has(col)) {
        try {
          this.db.exec(
            `ALTER TABLE equipment_catalog_sync_logs ADD COLUMN ${col} ${def}`,
          );
        } catch {
          // Column may already exist
        }
      }
    }

    // Seed verified equipment catalog items idempotently (never overwrite later syncs)
    const nowIso = new Date().toISOString();
    const seedStmt = this.db.prepare(`
      INSERT OR IGNORE INTO equipment_catalog (
        object_id, equipment_name, module_id, main_module, submodule_id,
        sub_module_name, is_eligible, catalog_version, created_at, updated_at
      ) VALUES (
        @object_id, @equipment_name, @module_id, @main_module, @submodule_id,
        @sub_module_name, 1, 'seed-verified-v1', @now, @now
      )
    `);
    for (const item of VERIFIED_SEED_EQUIPMENT) {
      seedStmt.run({
        object_id: item.object_id,
        equipment_name: item.equipment_name,
        module_id: item.module_id,
        main_module: item.main_module,
        submodule_id: item.submodule_id,
        sub_module_name: item.submodule_id,
        now: nowIso,
      });
    }

    // Idempotently normalize legacy Unity submodule spellings (e.g. "MachineRoom_2" -> "Machine_Room_2")
    this.normalizeLegacySubmoduleRows();

    // Seed if empty
    const countRow = this.db
      .prepare("SELECT COUNT(*) as cnt FROM users")
      .get() as { cnt: number };
    if (countRow && countRow.cnt === 0) {
      this.seedInitialData();
    }

    this.db
      .prepare(
        `INSERT INTO schema_metadata (key, version, updated_at)
         VALUES ('schema_version', ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           version = excluded.version,
           updated_at = excluded.updated_at`,
      )
      .run(SQLITE_SCHEMA_VERSION, new Date().toISOString());
  }

  private normalizeLegacySubmoduleRows(): void {
    if (!this.db) return;
    const canonicalSubs = CANONICAL_SUBMODULES.map((c) => c.submodule_id);
    const subPlaceholders = canonicalSubs.map(() => "?").join(", ");

    const visitRows = this.db
      .prepare(
        `SELECT id, module_id, submodule_id FROM object_visits
         WHERE submodule_id IS NOT NULL
           AND submodule_id NOT IN (${subPlaceholders})`,
      )
      .all(...canonicalSubs) as Array<{
      id: number;
      module_id: number;
      submodule_id: string | null;
    }>;

    if (visitRows.length > 0) {
      const updateVisitStmt = this.db.prepare(
        `UPDATE object_visits SET submodule_id = ? WHERE id = ?`,
      );
      for (const vr of visitRows) {
        const norm = normalizeLegacyModuleFields(
          vr.submodule_id,
          vr.module_id,
          null,
        );
        if (norm.submodule_id && norm.submodule_id !== vr.submodule_id) {
          updateVisitStmt.run(norm.submodule_id, vr.id);
        }
      }
    }

    const canonicalMains = Array.from(
      new Set(CANONICAL_SUBMODULES.map((c) => c.main_module)),
    );
    const mainPlaceholders = canonicalMains.map(() => "?").join(", ");
    const sessionRows = this.db
      .prepare(
        `SELECT id, module_id, main_module, sub_module FROM module_session_entries
         WHERE module_id IS NULL
            OR sub_module NOT IN (${subPlaceholders})
            OR main_module NOT IN (${mainPlaceholders})`,
      )
      .all(...canonicalSubs, ...canonicalMains) as Array<{
      id: number;
      module_id: number | null;
      main_module: string;
      sub_module: string;
    }>;

    if (sessionRows.length > 0) {
      const updateSessionStmt = this.db.prepare(
        `UPDATE module_session_entries
         SET module_id = ?, main_module = ?, sub_module = ?
         WHERE id = ?`,
      );
      for (const sr of sessionRows) {
        const norm = normalizeLegacyModuleFields(
          sr.sub_module,
          sr.module_id,
          sr.main_module,
        );
        const nextSub = norm.submodule_id ?? sr.sub_module;
        const nextMain = norm.main_module || sr.main_module;
        if (
          norm.module_id !== sr.module_id ||
          nextMain !== sr.main_module ||
          nextSub !== sr.sub_module
        ) {
          updateSessionStmt.run(norm.module_id, nextMain, nextSub, sr.id);
        }
      }
    }
  }

  private getUserColumns(): Set<string> {
    if (!this.db) return new Set();
    const cols = this.db.prepare("PRAGMA table_info(users)").all() as {
      name: string;
    }[];
    return new Set(cols.map((c) => c.name));
  }

  private getOtpColumns(): Set<string> {
    if (!this.db) return new Set();
    const cols = this.db
      .prepare("PRAGMA table_info(password_reset_otps)")
      .all() as {
      name: string;
    }[];
    return new Set(cols.map((c) => c.name));
  }

  private getQuestionColumns(): Set<string> {
    if (!this.db) return new Set();
    const cols = this.db.prepare("PRAGMA table_info(questions)").all() as {
      name: string;
    }[];
    return new Set(cols.map((c) => c.name));
  }

  private getAttemptColumns(): Set<string> {
    if (!this.db) return new Set();
    const cols = this.db.prepare("PRAGMA table_info(attempts)").all() as {
      name: string;
    }[];
    return new Set(cols.map((c) => c.name));
  }

  private seedInitialData(): void {
    if (!this.db) return;
    const permColsSql = ALL_MODULE_PERMISSION_FIELDS.join(", ");
    const permParamsSql = ALL_MODULE_PERMISSION_FIELDS.map((c) => `@${c}`).join(", ");
    const stmt = this.db.prepare(`
      INSERT INTO users (
        email, role, status, last_login, password, name, division, designation,
        ${permColsSql}
      ) VALUES (
        @email, @role, @status, @last_login, @password, @name, @division, @designation,
        ${permParamsSql}
      )
    `);

    const insertMany = this.db.transaction(
      (users: typeof DEFAULT_SEED_USERS) => {
        for (const u of users) {
          const perms = resolveUserPermissions(u, true);
          const permParams: Record<string, number> = {};
          for (const field of ALL_MODULE_PERMISSION_FIELDS) {
            permParams[field] = perms[field] ? 1 : 0;
          }
          stmt.run({
            email: u.email,
            role: u.role,
            status: u.status ? 1 : 0,
            last_login: u.last_login || null,
            password: u.password,
            name: (u as any).name || null,
            division: (u as any).division || null,
            designation: (u as any).designation || null,
            ...permParams,
          });
        }
      },
    );

    insertMany(DEFAULT_SEED_USERS);
  }

  // --- Users CRUD ---

  public async getAllUsers(): Promise<User[]> {
    const db = this.getDb();
    const rows = db
      .prepare(`SELECT ${SAFE_USER_SELECT_COLUMNS} FROM users ORDER BY id ASC`)
      .all() as RawUserRow[];
    return rows.map(mapUserRow);
  }

  public async getUsersPaginated(options?: {
    page?: number;
    limit?: number;
    search?: string;
  }): Promise<PaginatedResult<User> & { stats: UsersListStats }> {
    const db = this.getDb();
    const page = Math.max(1, Number(options?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(options?.limit) || 20));
    const offset = (page - 1) * limit;
    const search = (options?.search || "").trim().toLowerCase();

    const params: any[] = [];
    let whereSql = "";
    if (search) {
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
      whereSql = `WHERE (LOWER(email) LIKE ? OR LOWER(COALESCE(name, '')) LIKE ? OR LOWER(COALESCE(role, '')) LIKE ?)`;
    }

    const rows = db
      .prepare(
        `SELECT ${SAFE_USER_SELECT_COLUMNS} FROM users ${whereSql} ORDER BY id ASC LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset) as RawUserRow[];

    const countRow = db
      .prepare(`SELECT COUNT(*) AS total FROM users ${whereSql}`)
      .get(...params) as { total: number };

    const statsRow = db
      .prepare(`
        SELECT
          COUNT(*) AS total_users,
          COALESCE(SUM(CASE WHEN status THEN 1 ELSE 0 END), 0) AS active_users,
          COALESCE(SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END), 0) AS admin_count,
          COALESCE(SUM(CASE WHEN role != 'admin' THEN 1 ELSE 0 END), 0) AS crew_count
        FROM users
      `)
      .get() as {
      total_users: number;
      active_users: number;
      admin_count: number;
      crew_count: number;
    };

    const total = Number(countRow?.total || 0);
    return {
      items: rows.map(mapUserRow),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
      stats: {
        total_users: Number(statsRow?.total_users || 0),
        active_users: Number(statsRow?.active_users || 0),
        admin_count: Number(statsRow?.admin_count || 0),
        crew_count: Number(statsRow?.crew_count || 0),
      },
    };
  }

  public async getUserById(id: number): Promise<User | null> {
    const db = this.getDb();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as
      | RawUserRow
      | undefined;
    return row ? mapUserRow(row) : null;
  }

  public async getUserByEmail(email: string): Promise<User | null> {
    const db = this.getDb();
    const row = db
      .prepare("SELECT * FROM users WHERE LOWER(email) = LOWER(?)")
      .get(email.trim()) as RawUserRow | undefined;
    return row ? mapUserRow(row) : null;
  }

  public async createUser(
    userData: Omit<User, "id" | "last_login">,
  ): Promise<User> {
    const db = this.getDb();

    const rawPwd = userData.password || "password123";
    const passwordToSave = rawPwd.startsWith("$2b$")
      ? rawPwd
      : hashPassword(rawPwd);

    const permColsSql = ALL_MODULE_PERMISSION_FIELDS.join(", ");
    const permParamsSql = ALL_MODULE_PERMISSION_FIELDS.map((c) => `@${c}`).join(", ");
    const query = `
      INSERT INTO users (
        email, role, status, last_login, password, name, division, designation,
        ${permColsSql}
      ) VALUES (
        @email, @role, @status, @last_login, @password, @name, @division, @designation,
        ${permParamsSql}
      )
    `;

    const perms = resolveUserPermissions(userData, true);
    const permParams: Record<string, number> = {};
    for (const field of ALL_MODULE_PERMISSION_FIELDS) {
      permParams[field] = perms[field] ? 1 : 0;
    }

    const stmt = db.prepare(query);
    const info = stmt.run({
      email: userData.email.trim(),
      role: userData.role === "admin" ? "admin" : "crew",
      status: userData.status !== false ? 1 : 0,
      last_login: (userData as any).last_login || null,
      password: passwordToSave,
      name: userData.name || null,
      division: userData.division || null,
      designation: userData.designation || null,
      ...permParams,
    });

    const createdId = Number(info.lastInsertRowid);
    const created = await this.getUserById(createdId);
    if (!created) {
      throw new Error("Failed to retrieve created user from SQLite database");
    }
    return created;
  }

  public async updateUser(
    id: number,
    updates: Partial<User>,
  ): Promise<User | null> {
    const db = this.getDb();
    const current = await this.getUserById(id);
    if (!current) return null;

    const merged = { ...current, ...updates };
    const lastLoginToSave =
      updates.last_login !== undefined
        ? updates.last_login || null
        : current.last_login || null;

    let passwordToSave = current.password || hashPassword("password123");
    if (updates.password && updates.password.trim()) {
      passwordToSave = updates.password.startsWith("$2b$")
        ? updates.password
        : hashPassword(updates.password);
    }

    const permSetSql = ALL_MODULE_PERMISSION_FIELDS.map((c) => `${c} = @${c}`).join(",\n        ");
    const perms = resolveUserPermissions(merged, true);
    const permParams: Record<string, number> = {};
    for (const field of ALL_MODULE_PERMISSION_FIELDS) {
      permParams[field] = perms[field] ? 1 : 0;
    }

    const stmt = db.prepare(`
      UPDATE users SET
        email = @email,
        role = @role,
        status = @status,
        last_login = @last_login,
        password = @password,
        name = @name,
        division = @division,
        designation = @designation,
        ${permSetSql}
      WHERE id = @id
    `);

    stmt.run({
      id,
      email: merged.email.trim(),
      role: merged.role === "admin" ? "admin" : "crew",
      status: merged.status ? 1 : 0,
      last_login: lastLoginToSave,
      password: passwordToSave,
      name: merged.name || null,
      division: merged.division || null,
      designation: merged.designation || null,
      ...permParams,
    });

    return this.getUserById(id);
  }

  public async deleteUser(id: number): Promise<boolean> {
    const db = this.getDb();
    const info = db.prepare("DELETE FROM users WHERE id = ?").run(id);
    return info.changes > 0;
  }

  // --- Attempts CRUD ---

  private maybeSweepStaleHeartbeatAttemptsSync(minIntervalMs = 15000): void {
    const now = Date.now();
    if (now - this.lastSweepMs < minIntervalMs) {
      return;
    }
    this.lastSweepMs = now;
    this.sweepStaleHeartbeatAttemptsSync();
  }

  public async getDashboardStats(options?: {
    userId?: number;
    tzOffsetMinutes?: number;
  }): Promise<DashboardSummaryStats> {
    this.maybeSweepStaleHeartbeatAttemptsSync();
    const db = this.getDb();

    const hasUser =
      typeof options?.userId === "number" && Number.isInteger(options.userId);
    const params: any[] = hasUser ? [options!.userId] : [];
    const userWhere = hasUser ? "WHERE user_id = ?" : "";

    const scalarRows = db
      .prepare(
        `SELECT module_id, started_at, ended_at, attempt_status, result, steps FROM attempts ${userWhere}`,
      )
      .all(...params) as Array<{
      module_id: number;
      started_at: string;
      ended_at: string | null;
      attempt_status: string | null;
      result: string | null;
      steps: string | null;
    }>;

    let runningAttempts = 0;
    let totalSuccessful = 0;
    const recentRows: Array<{ module_id: number; started_at: string }> = [];
    const cutoffMs = Date.now() - 9 * 24 * 60 * 60 * 1000;

    for (const r of scalarRows) {
      const s = (r.attempt_status || "").trim().toLowerCase();
      let resStr = (r.result || "").trim().toUpperCase();
      if (!resStr && r.steps) {
        try {
          const parsed = JSON.parse(r.steps);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            resStr = String(parsed.summary?.result || parsed.result || "")
              .trim()
              .toUpperCase();
          }
        } catch {}
      }
      const isRunning =
        isRunningAttemptStatusValue(s) ||
        (!r.ended_at &&
          (resStr === "YET TO ATTEMPT" ||
            resStr === "IN PROGRESS" ||
            resStr === "IN_PROGRESS"));
      if (isRunning) {
        runningAttempts += 1;
      } else if (resStr === "PASS" || resStr === "PASSED") {
        totalSuccessful += 1;
      }

      if (r.started_at) {
        const ms = Date.parse(r.started_at);
        if (!Number.isNaN(ms) && ms >= cutoffMs) {
          recentRows.push({ module_id: r.module_id, started_at: r.started_at });
        }
      }
    }

    const totalAttempts = scalarRows.length;
    const totalFailed = Math.max(
      0,
      totalAttempts - runningAttempts - totalSuccessful,
    );
    const buckets = build7DayBuckets(recentRows, options?.tzOffsetMinutes || 0);

    const userAgg = hasUser
      ? { total_users: 1, active_users: 1 }
      : (db
          .prepare(
            `SELECT COUNT(*) AS total_users, COALESCE(SUM(CASE WHEN status THEN 1 ELSE 0 END), 0) AS active_users FROM users`,
          )
          .get() as { total_users: number; active_users: number });

    return {
      total_users: Number(userAgg?.total_users || 0),
      active_users: Number(userAgg?.active_users || 0),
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
    this.maybeSweepStaleHeartbeatAttemptsSync();
    const db = this.getDb();

    const page = Math.max(1, Number(options?.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(options?.limit) || 20));
    const offset = (page - 1) * limit;
    const slim = Boolean(options?.slim);
    const includeTelemetry =
      options?.includeTelemetry !== undefined ? options.includeTelemetry : !slim;

    const conditions: string[] = [];
    const params: any[] = [];
    if (options?.userId !== undefined) {
      conditions.push("a.user_id = ?");
      params.push(options.userId);
    }
    if (options?.moduleId !== undefined) {
      conditions.push("a.module_id = ?");
      params.push(options.moduleId);
    }
    const whereSql =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const countRow = db
      .prepare(`SELECT COUNT(*) AS total FROM attempts a ${whereSql}`)
      .get(...params) as { total: number };
    const total = Number(countRow?.total || 0);

    const rows = db
      .prepare(`
        SELECT
          a.*,
          u.email as user_email,
          u.name as user_name,
          u.division as user_division,
          u.designation as user_designation
        FROM attempts a
        LEFT JOIN users u ON a.user_id = u.id
        ${whereSql}
        ORDER BY a.id DESC
        LIMIT ? OFFSET ?
      `)
      .all(...params, limit, offset) as RawAttemptRow[];

    if (rows.length === 0) {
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

    const visitsByAttempt = new Map<number, ObjectVisit[]>();
    const sessionsByAttempt = new Map<number, ModuleSessionEntry[]>();
    let catalogItems: EquipmentCatalogItem[] = [];
    let syncedSubmodules = new Set<string>();

    if (includeTelemetry) {
      const attemptIds = rows.map((r) => Number(r.id));
      const placeholders = attemptIds.map(() => "?").join(", ");

      catalogItems = (
        db
          .prepare(`SELECT * FROM equipment_catalog ORDER BY id ASC`)
          .all() as RawEquipmentCatalogRow[]
      ).map(mapEquipmentCatalogRow);
      syncedSubmodules = this.getSyncedSubmoduleKeysSync(db);

      const visitRows = db
        .prepare(
          `SELECT * FROM object_visits WHERE attempt_id IN (${placeholders}) ORDER BY id ASC`,
        )
        .all(...attemptIds) as RawObjectVisitRow[];
      for (const vr of visitRows) {
        const mapped = mapObjectVisitRow(vr);
        const list = visitsByAttempt.get(mapped.attempt_id) ?? [];
        list.push(mapped);
        visitsByAttempt.set(mapped.attempt_id, list);
      }

      const sessionRows = db
        .prepare(
          `SELECT * FROM module_session_entries WHERE attempt_id IN (${placeholders}) ORDER BY entry_sequence ASC, id ASC`,
        )
        .all(...attemptIds) as RawModuleSessionEntryRow[];
      for (const sr of sessionRows) {
        const mapped = mapModuleSessionEntryRow(sr);
        const list = sessionsByAttempt.get(mapped.attempt_id) ?? [];
        list.push(mapped);
        sessionsByAttempt.set(mapped.attempt_id, list);
      }
    }

    const items = rows.map((row) => {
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
    this.maybeSweepStaleHeartbeatAttemptsSync();
    const db = this.getDb();
    const rows = db
      .prepare(`
      SELECT 
        a.*,
        u.email as user_email,
        u.name as user_name,
        u.division as user_division,
        u.designation as user_designation
      FROM attempts a
      LEFT JOIN users u ON a.user_id = u.id
      ORDER BY a.id DESC
    `)
      .all() as RawAttemptRow[];

    const catalogItems = (
      db
        .prepare(`SELECT * FROM equipment_catalog ORDER BY id ASC`)
        .all() as RawEquipmentCatalogRow[]
    ).map(mapEquipmentCatalogRow);
    const syncedSubmodules = this.getSyncedSubmoduleKeysSync(db);

    const visitRows = db
      .prepare(`SELECT * FROM object_visits ORDER BY id ASC`)
      .all() as RawObjectVisitRow[];
    const visitsByAttempt = new Map<number, ObjectVisit[]>();
    for (const vr of visitRows) {
      const mapped = mapObjectVisitRow(vr);
      const list = visitsByAttempt.get(mapped.attempt_id) ?? [];
      list.push(mapped);
      visitsByAttempt.set(mapped.attempt_id, list);
    }

    const sessionRows = db
      .prepare(
        `SELECT * FROM module_session_entries ORDER BY entry_sequence ASC, id ASC`,
      )
      .all() as RawModuleSessionEntryRow[];
    const sessionsByAttempt = new Map<number, ModuleSessionEntry[]>();
    for (const sr of sessionRows) {
      const mapped = mapModuleSessionEntryRow(sr);
      const list = sessionsByAttempt.get(mapped.attempt_id) ?? [];
      list.push(mapped);
      sessionsByAttempt.set(mapped.attempt_id, list);
    }

    return rows.map((row) => {
      const attempt = mapAttemptRow(row);
      const attemptVisits = visitsByAttempt.get(attempt.id) ?? [];
      attempt.object_visits = groupObjectVisitsBySubmodule(
        attemptVisits,
        catalogItems,
        syncedSubmodules,
      );
      const attemptSessions = sessionsByAttempt.get(attempt.id) ?? [];
      attempt.module_sessions = summarizeModuleSessions(attemptSessions);
      return attempt;
    });
  }

  private getSyncedSubmoduleKeysSync(db: Database.Database): Set<string> {
    const syncRows = db
      .prepare(`SELECT module_id, submodule_id FROM equipment_catalog_submodule_syncs`)
      .all() as Array<{ module_id: number; submodule_id: string }>;
    const set = new Set<string>();
    for (const sr of syncRows) {
      set.add(makeSubmoduleSyncKey(Number(sr.module_id), String(sr.submodule_id)));
    }
    return set;
  }

  public async getAttemptById(id: number): Promise<Attempt | null> {
    const db = this.getDb();
    const row = db
      .prepare(`
      SELECT 
        a.*,
        u.email as user_email,
        u.name as user_name,
        u.division as user_division,
        u.designation as user_designation
      FROM attempts a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.id = ?
    `)
      .get(id) as RawAttemptRow | undefined;
    if (!row) return null;
    const attempt = mapAttemptRow(row);
    const catalogItems = (
      db
        .prepare(`SELECT * FROM equipment_catalog ORDER BY id ASC`)
        .all() as RawEquipmentCatalogRow[]
    ).map(mapEquipmentCatalogRow);
    const syncedSubmodules = this.getSyncedSubmoduleKeysSync(db);
    const visitRows = db
      .prepare(`SELECT * FROM object_visits WHERE attempt_id = ? ORDER BY id ASC`)
      .all(id) as RawObjectVisitRow[];
    attempt.object_visits = groupObjectVisitsBySubmodule(
      visitRows.map(mapObjectVisitRow),
      catalogItems,
      syncedSubmodules,
    );
    const sessionRows = db
      .prepare(
        `SELECT * FROM module_session_entries WHERE attempt_id = ? ORDER BY entry_sequence ASC, id ASC`,
      )
      .all(id) as RawModuleSessionEntryRow[];
    attempt.module_sessions = summarizeModuleSessions(
      sessionRows.map(mapModuleSessionEntryRow),
    );
    return attempt;
  }

  public async getLatestRunningAttempt(
    userId: number,
    moduleId?: number,
  ): Promise<Attempt | null> {
    this.sweepStaleHeartbeatAttemptsSync();
    const db = this.getDb();
    let query = `
      SELECT 
        a.*,
        u.email as user_email,
        u.name as user_name,
        u.division as user_division,
        u.designation as user_designation
      FROM attempts a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.user_id = ?
        AND (
          LOWER(TRIM(COALESCE(a.attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
          OR (a.ended_at IS NULL AND LOWER(TRIM(COALESCE(a.result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
        )
    `;
    const params: any[] = [userId];

    if (moduleId !== undefined && moduleId !== null && !isNaN(Number(moduleId))) {
      query += ` AND a.module_id = ?`;
      params.push(Number(moduleId));
    }

    query += ` ORDER BY a.id DESC LIMIT 1`;

    let row = db.prepare(query).get(...params) as RawAttemptRow | undefined;

    // Fallback without module_id filter if not found
    if (!row && moduleId !== undefined && moduleId !== null) {
      const fallbackQuery = `
        SELECT 
          a.*,
          u.email as user_email,
          u.name as user_name,
          u.division as user_division,
          u.designation as user_designation
        FROM attempts a
        LEFT JOIN users u ON a.user_id = u.id
        WHERE a.user_id = ?
          AND (
            LOWER(TRIM(COALESCE(a.attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
            OR (a.ended_at IS NULL AND LOWER(TRIM(COALESCE(a.result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
          )
        ORDER BY a.id DESC LIMIT 1
      `;
      row = db.prepare(fallbackQuery).get(userId) as RawAttemptRow | undefined;
    }

    return row ? mapAttemptRow(row) : null;
  }

  public async createAttempt(
    attemptData: Omit<Attempt, "id">,
  ): Promise<Attempt> {
    const db = this.getDb();
    const stmt = db.prepare(`
      INSERT INTO attempts (
        attempt_number, user_id, module_id, started_at, ended_at, result, steps, attempt_status, last_seen_at, end_reason
      ) VALUES (
        1, @user_id, @module_id, @started_at, @ended_at, @result, @steps, @attempt_status, @last_seen_at, @end_reason
      )
    `);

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
      ? (toUtcIsoString(attemptData.completed_at || (attemptData as any).ended_at) || null)
      : (toUtcIsoString(attemptData.completed_at || (attemptData as any).ended_at) || new Date().toISOString());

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

    const info = stmt.run({
      user_id: attemptData.user_id,
      module_id: attemptData.module_id,
      started_at: toUtcIsoString(attemptData.started_at) || new Date().toISOString(),
      ended_at: finalEndedAt,
      result: finalResult,
      steps: stepsJson,
      attempt_status: finalStatus,
      last_seen_at: finalLastSeenAt,
      end_reason: finalEndReason,
    });

    const createdId = Number(info.lastInsertRowid);
    const created = await this.getAttemptById(createdId);
    if (!created) {
      throw new Error(
        "Failed to retrieve created attempt from SQLite database",
      );
    }
    return created;
  }

  public async updateAttempt(
    id: number,
    updates: Partial<Attempt>,
  ): Promise<Attempt | null> {
    const db = this.getDb();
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
      ? (toUtcIsoString(updates.completed_at || (updates as any).ended_at) || null)
      : (toUtcIsoString(updates.completed_at || updates.completedAt || (updates as any).ended_at) || new Date().toISOString());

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
      completed_at: finalEndedAt,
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

    const stmt = db.prepare(`
      UPDATE attempts SET
        module_id = @module_id,
        started_at = @started_at,
        ended_at = @ended_at,
        result = @result,
        steps = @steps,
        attempt_status = @attempt_status,
        last_seen_at = @last_seen_at,
        end_reason = @end_reason
      WHERE id = @id
    `);

    stmt.run({
      id,
      module_id: updates.module_id ?? current.module_id,
      started_at: toUtcIsoString(updates.started_at) || current.started_at || new Date().toISOString(),
      ended_at: finalEndedAt,
      result: finalResult,
      steps: stepsJson,
      attempt_status: finalStatus,
      last_seen_at: finalLastSeenAt,
      end_reason: finalEndReason,
    });

    return this.getAttemptById(id);
  }

  public async recordAttemptHeartbeat(
    id: number,
    seenAtIso?: string,
  ): Promise<{ updated: boolean; attempt: Attempt | null }> {
    this.sweepStaleHeartbeatAttemptsSync();
    const db = this.getDb();
    const utcNow = toUtcIsoString(seenAtIso) || new Date().toISOString();

    const info = db
      .prepare(`
        UPDATE attempts
        SET last_seen_at = @last_seen_at
        WHERE id = @id
          AND (
            LOWER(TRIM(COALESCE(attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
            OR (ended_at IS NULL AND LOWER(TRIM(COALESCE(result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
          )
      `)
      .run({
        id,
        last_seen_at: utcNow,
      });

    const attempt = await this.getAttemptById(id);
    return {
      updated: info.changes > 0,
      attempt,
    };
  }

  private sweepStaleHeartbeatAttemptsSync(
    maxIdleMs = 2 * 60 * 1000,
  ): Array<{
    id: number;
    oldStatus: string;
    newStatus: string;
    lastSeenAt: string;
  }> {
    const db = this.getDb();
    const cutoffMs = Date.now() - maxIdleMs;
    const nowUtc = new Date().toISOString();

    const candidates = db
      .prepare(`
        SELECT id, attempt_status, result, steps, last_seen_at, ended_at
        FROM attempts
        WHERE (
          LOWER(TRIM(COALESCE(attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
          OR (ended_at IS NULL AND LOWER(TRIM(COALESCE(result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
        )
        AND last_seen_at IS NOT NULL
        AND TRIM(CAST(last_seen_at AS TEXT)) != ''
      `)
      .all() as Array<{
      id: number;
      attempt_status: string | null;
      result: string | null;
      steps: string | null;
      last_seen_at: string | null;
      ended_at: string | null;
    }>;

    const endedList: Array<{
      id: number;
      oldStatus: string;
      newStatus: string;
      lastSeenAt: string;
    }> = [];

    const updateStmt = db.prepare(`
      UPDATE attempts SET
        attempt_status = 'Ended',
        result = 'FAIL',
        ended_at = @ended_at,
        end_reason = 'timeout',
        steps = @steps
      WHERE id = @id
        AND last_seen_at IS NOT NULL
        AND (
          LOWER(TRIM(COALESCE(attempt_status, ''))) IN ('running', 'attempting', 'in_progress', 'in progress')
          OR (ended_at IS NULL AND LOWER(TRIM(COALESCE(result, ''))) IN ('yet to attempt', 'in progress', 'in_progress'))
        )
    `);

    for (const row of candidates) {
      const normalizedSeen = toUtcIsoString(row.last_seen_at);
      if (!normalizedSeen) continue;
      const seenMs = Date.parse(normalizedSeen);
      if (isNaN(seenMs) || seenMs >= cutoffMs) continue;

      let existingPayload: Record<string, any> = {};
      if (row.steps) {
        try {
          const parsed = JSON.parse(row.steps);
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

      const res = updateStmt.run({
        id: row.id,
        ended_at: nowUtc,
        steps: JSON.stringify(nextPayload),
      });

      if (res.changes > 0) {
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
    return this.sweepStaleHeartbeatAttemptsSync(maxIdleMs);
  }

  public async deleteAttempt(id: number): Promise<boolean> {
    const db = this.getDb();
    db.prepare("DELETE FROM object_visits WHERE attempt_id = ?").run(id);
    db.prepare("DELETE FROM module_session_entries WHERE attempt_id = ?").run(id);
    const info = db.prepare("DELETE FROM attempts WHERE id = ?").run(id);
    return info.changes > 0;
  }

  public async dropAllAttempts(): Promise<boolean> {
    const db = this.getDb();
    db.prepare("DELETE FROM object_visits").run();
    db.prepare("DELETE FROM module_session_entries").run();
    db.prepare("DELETE FROM attempts").run();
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
    const db = this.getDb();
    const visitedAt = toUtcIsoString(input.visited_at) || new Date().toISOString();
    const cleanObjectName = sanitizeVisitObjectName(
      input.object_name,
      input.object_id,
    );

    const catalogRow = db
      .prepare(
        `SELECT * FROM equipment_catalog WHERE LOWER(TRIM(object_id)) = LOWER(TRIM(?)) LIMIT 1`,
      )
      .get(input.object_id) as RawEquipmentCatalogRow | undefined;

    const resolvedSubmoduleId =
      normalizeSubmoduleId(input.submodule_id, input.module_id) ??
      (catalogRow && catalogRow.module_id === input.module_id
        ? catalogRow.submodule_id
        : null) ??
      getDefaultSubmoduleForModule(input.module_id) ??
      null;

    const info = db
      .prepare(`
        INSERT OR IGNORE INTO object_visits (
          attempt_id, user_id, module_id, submodule_id, object_id, object_name, visited_at
        ) VALUES (
          @attempt_id, @user_id, @module_id, @submodule_id, @object_id, @object_name, @visited_at
        )
      `)
      .run({
        attempt_id: input.attempt_id,
        user_id: input.user_id,
        module_id: input.module_id,
        submodule_id: resolvedSubmoduleId,
        object_id: input.object_id,
        object_name: cleanObjectName,
        visited_at: visitedAt,
      });

    if (info.changes === 0 && (resolvedSubmoduleId || cleanObjectName)) {
      db.prepare(`
        UPDATE object_visits
        SET submodule_id = COALESCE(submodule_id, ?),
            object_name = COALESCE(NULLIF(TRIM(object_name), ''), ?)
        WHERE attempt_id = ? AND module_id = ? AND object_id = ?
      `).run(
        resolvedSubmoduleId,
        cleanObjectName,
        input.attempt_id,
        input.module_id,
        input.object_id,
      );
    }

    // Safely backfill/insert Unity-sent equipment name into catalog without overwriting admin-uploaded names
    let resolvedCatalogName =
      catalogRow?.equipment_name && catalogRow.equipment_name.trim() !== ""
        ? catalogRow.equipment_name
        : null;

    if (cleanObjectName) {
      const nowIso = new Date().toISOString();
      if (!catalogRow) {
        const effectiveCatalogSub =
          resolvedSubmoduleId ??
          getDefaultSubmoduleForModule(input.module_id) ??
          `Module_${input.module_id}`;
        const mainModule =
          MAIN_MODULE_NAMES[input.module_id] || `Module ${input.module_id}`;
        const subModuleName =
          getSubmoduleDisplayName(effectiveCatalogSub) || effectiveCatalogSub;
        db.prepare(`
          INSERT OR IGNORE INTO equipment_catalog (
            object_id, equipment_name, module_id, main_module, submodule_id,
            sub_module_name, is_eligible, catalog_version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, 'unity-visit', ?, ?)
        `).run(
          input.object_id,
          cleanObjectName,
          input.module_id,
          mainModule,
          effectiveCatalogSub,
          subModuleName,
          nowIso,
          nowIso,
        );
        resolvedCatalogName = cleanObjectName;
      } else if (!resolvedCatalogName) {
        db.prepare(`
          UPDATE equipment_catalog
          SET equipment_name = ?,
              updated_at = ?
          WHERE id = ?
            AND (equipment_name IS NULL OR TRIM(equipment_name) = '')
        `).run(cleanObjectName, nowIso, catalogRow.id);
        resolvedCatalogName = cleanObjectName;
      }
    }

    const row = db
      .prepare(`
        SELECT * FROM object_visits
        WHERE attempt_id = ? AND module_id = ? AND object_id = ?
        LIMIT 1
      `)
      .get(input.attempt_id, input.module_id, input.object_id) as RawObjectVisitRow;

    const visit = mapObjectVisitRow(row);
    visit.equipment_name = resolvedCatalogName;
    visit.display_name =
      visit.object_name || resolvedCatalogName || visit.object_id;

    const summary = await this.getObjectVisitsByAttempt(
      input.attempt_id,
      input.module_id,
      resolvedSubmoduleId ?? undefined,
    );

    return {
      inserted: info.changes > 0,
      visit,
      summary,
    };
  }

  public async getObjectVisitsByAttempt(
    attemptId: number,
    moduleId?: number,
    submoduleId?: string,
  ): Promise<AttemptObjectVisitsSummary> {
    const db = this.getDb();
    const rows = (
      moduleId !== undefined
        ? db
            .prepare(
              `SELECT * FROM object_visits WHERE attempt_id = ? AND module_id = ? ORDER BY id ASC`,
            )
            .all(attemptId, moduleId)
        : db
            .prepare(
              `SELECT * FROM object_visits WHERE attempt_id = ? ORDER BY id ASC`,
            )
            .all(attemptId)
    ) as RawObjectVisitRow[];

    const catalogItems = (
      db
        .prepare(`SELECT * FROM equipment_catalog ORDER BY id ASC`)
        .all() as RawEquipmentCatalogRow[]
    ).map(mapEquipmentCatalogRow);
    const syncedSubmodules = this.getSyncedSubmoduleKeysSync(db);

    const visits = rows.map(mapObjectVisitRow);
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
    const db = this.getDb();
    const nowIso = new Date().toISOString();
    const syncSource = input.source || "admin_ui";

    const runTx = db.transaction(() => {
      const existingRows = db
        .prepare(`SELECT * FROM equipment_catalog`)
        .all() as RawEquipmentCatalogRow[];
      const existingByObj = new Map<string, RawEquipmentCatalogRow>();
      for (const er of existingRows) {
        existingByObj.set(er.object_id, er);
      }

      const insertStmt = db.prepare(`
        INSERT INTO equipment_catalog (
          object_id, equipment_name, module_id, main_module, submodule_id,
          sub_module_name, is_eligible, catalog_version, created_at, updated_at
        ) VALUES (
          @object_id, @equipment_name, @module_id, @main_module, @submodule_id,
          @sub_module_name, @is_eligible, @catalog_version, @now, @now
        )
      `);

      const updateStmt = db.prepare(`
        UPDATE equipment_catalog SET
          equipment_name = @equipment_name,
          module_id = @module_id,
          main_module = @main_module,
          submodule_id = @submodule_id,
          sub_module_name = @sub_module_name,
          is_eligible = @is_eligible,
          catalog_version = @catalog_version,
          updated_at = @now
        WHERE object_id = @object_id
      `);

      const syncedByScope = new Map<string, Set<string>>();
      let upsertedCount = 0;
      let createdCount = 0;
      let updatedCount = 0;
      let unchangedCount = 0;

      for (const item of input.items) {
        const existing = existingByObj.get(item.object_id);
        const incomingName =
          typeof item.equipment_name === "string" &&
          item.equipment_name.trim() !== ""
            ? item.equipment_name.trim()
            : null;
        const resolvedName =
          incomingName ??
          (existing?.equipment_name && String(existing.equipment_name).trim() !== ""
            ? String(existing.equipment_name)
            : null);

        const incomingSubName =
          typeof item.sub_module_name === "string" &&
          item.sub_module_name.trim() !== ""
            ? item.sub_module_name.trim()
            : null;
        const resolvedSubName =
          incomingSubName ??
          (existing?.sub_module_name &&
          String(existing.sub_module_name).trim() !== ""
            ? String(existing.sub_module_name)
            : null);

        if (!existing) {
          insertStmt.run({
            object_id: item.object_id,
            equipment_name: resolvedName,
            module_id: item.module_id,
            main_module: item.main_module,
            submodule_id: item.submodule_id,
            sub_module_name: resolvedSubName,
            is_eligible: item.is_eligible ? 1 : 0,
            catalog_version: input.catalog_version,
            now: nowIso,
          });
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
            updateStmt.run({
              object_id: item.object_id,
              equipment_name: resolvedName,
              module_id: item.module_id,
              main_module: item.main_module,
              submodule_id: item.submodule_id,
              sub_module_name: resolvedSubName,
              is_eligible: item.is_eligible ? 1 : 0,
              catalog_version: input.catalog_version,
              now: nowIso,
            });
            updatedCount += 1;
          }
        }
        upsertedCount += 1;

        const scopeKey = `${item.module_id}::${item.submodule_id}`;
        let idSet = syncedByScope.get(scopeKey);
        if (!idSet) {
          idSet = new Set<string>();
          syncedByScope.set(scopeKey, idSet);
        }
        idSet.add(item.object_id);
      }

      let markedIneligibleCount = 0;
      if (input.replace_missing_as_ineligible) {
        const existingInScopeStmt = db.prepare(`
          SELECT object_id FROM equipment_catalog
          WHERE module_id = ? AND submodule_id = ? AND is_eligible = 1
        `);
        const markIneligibleStmt = db.prepare(`
          UPDATE equipment_catalog
          SET is_eligible = 0, catalog_version = ?, updated_at = ?
          WHERE module_id = ? AND submodule_id = ? AND object_id = ?
        `);
        for (const [scopeKey, idSet] of syncedByScope.entries()) {
          const [modStr, subId] = scopeKey.split("::");
          const modId = Number(modStr);
          const existingScopeRows = existingInScopeStmt.all(modId, subId) as Array<{
            object_id: string;
          }>;
          for (const er of existingScopeRows) {
            if (!idSet.has(er.object_id)) {
              const res = markIneligibleStmt.run(
                input.catalog_version,
                nowIso,
                modId,
                subId,
                er.object_id,
              );
              markedIneligibleCount += res.changes;
            }
          }
        }
      }

      const allCatalogRows = db
        .prepare(`SELECT * FROM equipment_catalog ORDER BY id ASC`)
        .all() as RawEquipmentCatalogRow[];
      const allItems = allCatalogRows.map(mapEquipmentCatalogRow);

      if (input.is_complete_sync !== false) {
        const upsertSubSyncStmt = db.prepare(`
          INSERT INTO equipment_catalog_submodule_syncs (
            module_id, main_module, submodule_id, catalog_version,
            synced_at, synced_by, total_items, eligible_items
          ) VALUES (
            @module_id, @main_module, @submodule_id, @catalog_version,
            @synced_at, @synced_by, @total_items, @eligible_items
          )
          ON CONFLICT(module_id, submodule_id) DO UPDATE SET
            main_module = excluded.main_module,
            catalog_version = excluded.catalog_version,
            synced_at = excluded.synced_at,
            synced_by = excluded.synced_by,
            total_items = excluded.total_items,
            eligible_items = excluded.eligible_items
        `);
        const scopeTotals = computeTotalsBySubmodule(allItems);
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
          upsertSubSyncStmt.run({
            module_id: modId,
            main_module: stat?.main_module || firstItem?.main_module || `Module ${modId}`,
            submodule_id: subId,
            catalog_version: input.catalog_version,
            synced_at: nowIso,
            synced_by: input.synced_by ?? null,
            total_items: stat?.total_count ?? 0,
            eligible_items: stat?.eligible_count ?? 0,
          });
        }
      }

      const syncedSubmodules = this.getSyncedSubmoduleKeysSync(db);
      const totals = computeTotalsBySubmodule(allItems, syncedSubmodules);
      const eligibleTotal = allItems.filter((i) => i.is_eligible).length;
      const syncedObjectIds = new Set(input.items.map((x) => x.object_id));
      const itemsWithoutName = allItems
        .filter(
          (i) =>
            syncedObjectIds.has(i.object_id) &&
            (!i.equipment_name || i.equipment_name.trim() === ""),
        )
        .map((i) => i.object_id);

      const logInfo = db
        .prepare(`
          INSERT INTO equipment_catalog_sync_logs (
            catalog_version, synced_at, synced_by, source,
            total_items, eligible_items,
            created_count, updated_count, unchanged_count, marked_ineligible_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.catalog_version,
          nowIso,
          input.synced_by ?? null,
          syncSource,
          allItems.length,
          eligibleTotal,
          createdCount,
          updatedCount,
          unchangedCount,
          markedIneligibleCount,
        );

      const logRow = db
        .prepare(`SELECT * FROM equipment_catalog_sync_logs WHERE id = ?`)
        .get(Number(logInfo.lastInsertRowid)) as RawEquipmentCatalogSyncLogRow;

      return {
        catalog_version: input.catalog_version,
        upserted_count: upsertedCount,
        created_count: createdCount,
        updated_count: updatedCount,
        unchanged_count: unchangedCount,
        marked_ineligible_count: markedIneligibleCount,
        items_without_name: itemsWithoutName,
        totals_by_submodule: totals,
        sync_log: mapEquipmentCatalogSyncLogRow(logRow),
      };
    });

    return runTx();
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
    const db = this.getDb();
    const allRows = db
      .prepare(`SELECT * FROM equipment_catalog ORDER BY module_id ASC, submodule_id ASC, id ASC`)
      .all() as RawEquipmentCatalogRow[];
    const allItems = allRows.map(mapEquipmentCatalogRow);
    const syncedSubmodules = this.getSyncedSubmoduleKeysSync(db);
    const totals = computeTotalsBySubmodule(allItems, syncedSubmodules);

    const normalizedSub = filters?.submodule_id
      ? normalizeSubmoduleId(filters.submodule_id, filters.module_id) ??
        filters.submodule_id
      : undefined;

    const filteredItems = allItems.filter((item) => {
      if (filters?.module_id !== undefined && item.module_id !== filters.module_id) {
        return false;
      }
      if (
        normalizedSub &&
        item.submodule_id.toLowerCase() !== normalizedSub.toLowerCase()
      ) {
        return false;
      }
      if (filters?.eligible_only && !item.is_eligible) {
        return false;
      }
      return true;
    });

    const recentLogRows = db
      .prepare(`SELECT * FROM equipment_catalog_sync_logs ORDER BY id DESC LIMIT 10`)
      .all() as RawEquipmentCatalogSyncLogRow[];

    const syncLogs = recentLogRows.map(mapEquipmentCatalogSyncLogRow);
    const latestSync = syncLogs.length > 0 ? syncLogs[0] : null;

    return {
      items: filteredItems,
      totals_by_submodule: totals,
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
    const db = this.getDb();
    const nowIso = new Date().toISOString();
    const existing = db
      .prepare(`SELECT * FROM module_session_entries WHERE entry_id = ? LIMIT 1`)
      .get(input.entry_id) as RawModuleSessionEntryRow | undefined;

    if (
      existing &&
      (Number(existing.attempt_id) !== input.attempt_id ||
        Number(existing.user_id) !== input.user_id)
    ) {
      return {
        created: false,
        conflict: true,
        conflict_reason: `Conflict: entry_id "${input.entry_id}" already belongs to attempt_id=${existing.attempt_id}, user_id=${existing.user_id}`,
        entry: mapModuleSessionEntryRow(existing),
      };
    }

    db.prepare(`
      INSERT INTO module_session_entries (
        entry_id, user_id, attempt_id, module_id, main_module, sub_module,
        entry_sequence, entry_timestamp_utc, exit_timestamp_utc,
        duration_seconds, is_open, closed_reason, created_at, updated_at
      ) VALUES (
        @entry_id, @user_id, @attempt_id, @module_id, @main_module, @sub_module,
        @entry_sequence, @entry_timestamp_utc, @exit_timestamp_utc,
        @duration_seconds, @is_open, @closed_reason, @now, @now
      )
      ON CONFLICT(entry_id) DO UPDATE SET
        module_id = COALESCE(excluded.module_id, module_session_entries.module_id),
        main_module = excluded.main_module,
        sub_module = excluded.sub_module,
        entry_sequence = excluded.entry_sequence,
        entry_timestamp_utc = excluded.entry_timestamp_utc,
        exit_timestamp_utc = CASE
          WHEN module_session_entries.is_open = 0 AND module_session_entries.exit_timestamp_utc IS NOT NULL
               AND (excluded.is_open = 1 OR excluded.exit_timestamp_utc IS NULL)
          THEN module_session_entries.exit_timestamp_utc
          ELSE excluded.exit_timestamp_utc
        END,
        duration_seconds = CASE
          WHEN module_session_entries.is_open = 0 AND module_session_entries.duration_seconds IS NOT NULL
               AND (excluded.is_open = 1 OR excluded.duration_seconds IS NULL)
          THEN module_session_entries.duration_seconds
          ELSE excluded.duration_seconds
        END,
        is_open = CASE
          WHEN module_session_entries.is_open = 0 AND module_session_entries.exit_timestamp_utc IS NOT NULL
          THEN 0
          ELSE excluded.is_open
        END,
        closed_reason = CASE
          WHEN module_session_entries.is_open = 0 AND module_session_entries.closed_reason IS NOT NULL
               AND excluded.closed_reason IS NULL
          THEN module_session_entries.closed_reason
          ELSE COALESCE(excluded.closed_reason, module_session_entries.closed_reason)
        END,
        updated_at = excluded.updated_at
    `).run({
      entry_id: input.entry_id,
      user_id: input.user_id,
      attempt_id: input.attempt_id,
      module_id: input.module_id,
      main_module: input.main_module,
      sub_module: input.sub_module,
      entry_sequence: input.entry_sequence,
      entry_timestamp_utc: input.entry_timestamp_utc,
      exit_timestamp_utc: input.exit_timestamp_utc ?? null,
      duration_seconds:
        input.duration_seconds !== undefined ? input.duration_seconds : null,
      is_open: input.is_open ? 1 : 0,
      closed_reason: input.closed_reason ?? null,
      now: nowIso,
    });

    const row = db
      .prepare(`SELECT * FROM module_session_entries WHERE entry_id = ? LIMIT 1`)
      .get(input.entry_id) as RawModuleSessionEntryRow;

    return {
      created: !existing,
      entry: mapModuleSessionEntryRow(row),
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
    const db = this.getDb();
    const where: string[] = [];
    const params: any[] = [];

    if (filters.user_id !== undefined) {
      where.push("user_id = ?");
      params.push(filters.user_id);
    }
    if (filters.attempt_id !== undefined) {
      where.push("attempt_id = ?");
      params.push(filters.attempt_id);
    }

    const sql =
      `SELECT * FROM module_session_entries` +
      (where.length ? ` WHERE ${where.join(" AND ")}` : "") +
      ` ORDER BY attempt_id ASC, entry_sequence ASC, id ASC`;

    const rows = db.prepare(sql).all(...params) as RawModuleSessionEntryRow[];
    const entries = filterModuleSessionEntries(
      rows.map(mapModuleSessionEntryRow),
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
    const db = this.getDb();
    const cleanEmail = email.toLowerCase().trim();

    const normalizeTime = (raw: string | undefined): number => {
      if (!raw) return 0;
      let str = raw.trim();
      if (!str.includes("T")) {
        str = str.replace(" ", "T");
      }
      if (!str.endsWith("Z") && !str.includes("+")) {
        str = str + "Z";
      }
      const parsed = new Date(str).getTime();
      return isNaN(parsed) ? 0 : parsed;
    };

    // 1. Check 60-second cooldown from last request
    const recent = db
      .prepare(
        "SELECT created_at FROM password_reset_otps WHERE email = ? ORDER BY id DESC LIMIT 1",
      )
      .get(cleanEmail) as { created_at: string } | undefined;

    if (recent?.created_at) {
      const lastTime = normalizeTime(recent.created_at);
      const elapsedSec = (Date.now() - lastTime) / 1000;
      if (elapsedSec < 60 && elapsedSec > -300) {
        const retryAfter = Math.min(60, Math.max(1, Math.ceil(60 - elapsedSec)));
        return {
          allowed: false,
          retryAfterSeconds: retryAfter,
          reason: `Please wait ${retryAfter} seconds before requesting a new verification code.`,
        };
      }
    }

    // 2. Check max 3 requests in the last 15 minutes
    const allRecent = db
      .prepare(
        "SELECT created_at FROM password_reset_otps WHERE email = ? ORDER BY id DESC LIMIT 10",
      )
      .all(cleanEmail) as Array<{ created_at: string }>;

    const fifteenMinutesAgo = Date.now() - 15 * 60 * 1000;
    const countInFifteenMin = allRecent.filter(
      (r) => normalizeTime(r.created_at) > fifteenMinutesAgo,
    ).length;

    if (countInFifteenMin >= 3) {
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
    const db = this.getDb();
    const cleanEmail = email.toLowerCase().trim();
    const nowIso = new Date().toISOString();

    // Invalidate prior unused OTPs for this email
    db.prepare(
      "UPDATE password_reset_otps SET used = 1 WHERE email = ? AND used = 0",
    ).run(cleanEmail);

    db.prepare(
      "INSERT INTO password_reset_otps (email, otp, otp_hash, attempts, max_attempts, expires_at, used, reset_token_used, created_at) VALUES (?, '', ?, 0, 5, ?, 0, 0, ?)",
    ).run(cleanEmail, otpHash, expiresAt.toISOString(), nowIso);
  }

  public async verifyOtpAndGenerateResetToken(
    email: string,
    otpHash: string,
    resetTokenHash: string,
    resetTokenExpiresAt: Date,
  ): Promise<{ success: boolean; error?: string; remainingAttempts?: number }> {
    const db = this.getDb();
    const cleanEmail = email.toLowerCase().trim();
    const nowIso = new Date().toISOString();

    const row = db
      .prepare(
        "SELECT id, otp_hash, attempts, max_attempts, expires_at, used FROM password_reset_otps WHERE email = ? AND used = 0 ORDER BY id DESC LIMIT 1",
      )
      .get(cleanEmail) as
      | {
          id: number;
          otp_hash: string;
          attempts: number;
          max_attempts: number;
          expires_at: string;
          used: number;
        }
      | undefined;

    if (!row) {
      return {
        success: false,
        error:
          "No active verification code found. Please request a new code.",
      };
    }

    // Check expiration
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare(
        "UPDATE password_reset_otps SET used = 1 WHERE id = ?",
      ).run(row.id);
      return {
        success: false,
        error:
          "This verification code has expired. Please request a new one.",
      };
    }

    // Check if already reached max attempts
    if (row.attempts >= row.max_attempts) {
      db.prepare(
        "UPDATE password_reset_otps SET used = 1 WHERE id = ?",
      ).run(row.id);
      return {
        success: false,
        error:
          "Maximum verification attempts exceeded. This code has been invalidated for security. Please request a new code.",
        remainingAttempts: 0,
      };
    }

    // Check hash match
    if (row.otp_hash !== otpHash) {
      const newAttempts = row.attempts + 1;
      const remaining = Math.max(0, row.max_attempts - newAttempts);

      if (newAttempts >= row.max_attempts) {
        // Burn OTP permanently
        db.prepare(
          "UPDATE password_reset_otps SET attempts = ?, used = 1 WHERE id = ?",
        ).run(newAttempts, row.id);
        return {
          success: false,
          error:
            "Maximum verification attempts exceeded. For your security, this verification code has been permanently invalidated. Please request a new code.",
          remainingAttempts: 0,
        };
      }

      // Record failed attempt
      db.prepare(
        "UPDATE password_reset_otps SET attempts = ? WHERE id = ?",
      ).run(newAttempts, row.id);

      return {
        success: false,
        error: `Incorrect verification code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining before the code is burned.`,
        remainingAttempts: remaining,
      };
    }

    // SUCCESS: Invalidate OTP and issue ephemeral reset token
    db.prepare(
      "UPDATE password_reset_otps SET used = 1, reset_token_hash = ?, reset_token_expires_at = ?, reset_token_used = 0 WHERE id = ?",
    ).run(resetTokenHash, resetTokenExpiresAt.toISOString(), row.id);

    return { success: true };
  }

  public async verifyAndConsumeResetToken(
    email: string,
    resetTokenHash: string,
  ): Promise<boolean> {
    const db = this.getDb();
    const cleanEmail = email.toLowerCase().trim();
    const nowIso = new Date().toISOString();

    const row = db
      .prepare(
        "SELECT id FROM password_reset_otps WHERE email = ? AND reset_token_hash = ? AND reset_token_used = 0 AND reset_token_expires_at > ? ORDER BY id DESC LIMIT 1",
      )
      .get(cleanEmail, resetTokenHash, nowIso) as { id: number } | undefined;

    if (!row) return false;

    db.prepare(
      "UPDATE password_reset_otps SET reset_token_used = 1 WHERE id = ?",
    ).run(row.id);
    return true;
  }

  // ----------------- QUESTIONNAIRE CRUD -----------------

  public async getAllQuestions(options?: {
    activeOnly?: boolean;
    moduleId?: number | null;
    submoduleId?: string | null;
    language?: "en" | "hi";
  }): Promise<Question[]> {
    const db = this.getDb();
    const conditions: string[] = [];
    const params: any[] = [];

    if (options?.activeOnly) {
      conditions.push("is_active = 1");
    }
    if (options?.moduleId !== undefined && options?.moduleId !== null) {
      conditions.push("(module_id = ? OR module_id IS NULL)");
      params.push(options.moduleId);
    }
    if (options?.submoduleId !== undefined && options?.submoduleId !== null) {
      conditions.push("(submodule_id = ? OR submodule_id IS NULL)");
      params.push(options.submoduleId);
    }
    if (options?.language) {
      conditions.push("language = ?");
      params.push(options.language);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(`SELECT * FROM questions ${whereClause} ORDER BY id ASC`)
      .all(...params) as RawQuestionRow[];
    return rows.map(mapQuestionRow);
  }

  public async getQuestionById(id: number): Promise<Question | null> {
    const db = this.getDb();
    const row = db
      .prepare("SELECT * FROM questions WHERE id = ?")
      .get(id) as RawQuestionRow | undefined;
    return row ? mapQuestionRow(row) : null;
  }

  public async createQuestion(data: CreateQuestionInput): Promise<Question> {
    const db = this.getDb();
    const nowIso = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO questions (
        question_text, option_a, option_b, option_c, option_d,
        correct_option, language, module_id, submodule_id, is_active, created_at, updated_at
      ) VALUES (
        @question_text, @option_a, @option_b, @option_c, @option_d,
        @correct_option, @language, @module_id, @submodule_id, @is_active, @created_at, @updated_at
      )
    `);
    const info = stmt.run({
      question_text: data.question_text.trim(),
      option_a: data.option_a.trim(),
      option_b: data.option_b.trim(),
      option_c: data.option_c.trim(),
      option_d: data.option_d.trim(),
      correct_option: data.correct_option,
      language: data.language === "hi" ? "hi" : "en",
      module_id: data.module_id ?? null,
      submodule_id: data.submodule_id ?? null,
      is_active: data.is_active === false ? 0 : 1,
      created_at: nowIso,
      updated_at: nowIso,
    });
    const created = await this.getQuestionById(Number(info.lastInsertRowid));
    if (!created) throw new Error("Failed to create question");
    return created;
  }

  public async updateQuestion(
    id: number,
    updates: Partial<CreateQuestionInput>,
  ): Promise<Question | null> {
    const db = this.getDb();
    const current = await this.getQuestionById(id);
    if (!current) return null;

    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE questions SET
        question_text = @question_text,
        option_a = @option_a,
        option_b = @option_b,
        option_c = @option_c,
        option_d = @option_d,
        correct_option = @correct_option,
        language = @language,
        module_id = @module_id,
        submodule_id = @submodule_id,
        is_active = @is_active,
        updated_at = @updated_at
      WHERE id = @id
    `).run({
      id,
      question_text: (updates.question_text ?? current.question_text).trim(),
      option_a: (updates.option_a ?? current.option_a).trim(),
      option_b: (updates.option_b ?? current.option_b).trim(),
      option_c: (updates.option_c ?? current.option_c).trim(),
      option_d: (updates.option_d ?? current.option_d).trim(),
      correct_option: updates.correct_option ?? current.correct_option,
      language: updates.language ?? current.language,
      module_id:
        updates.module_id !== undefined ? updates.module_id : current.module_id,
      submodule_id:
        updates.submodule_id !== undefined
          ? updates.submodule_id
          : (current.submodule_id ?? null),
      is_active:
        updates.is_active !== undefined
          ? updates.is_active
            ? 1
            : 0
          : current.is_active
            ? 1
            : 0,
      updated_at: nowIso,
    });

    return this.getQuestionById(id);
  }

  public async deleteQuestion(id: number): Promise<boolean> {
    const db = this.getDb();
    const info = db.prepare("DELETE FROM questions WHERE id = ?").run(id);
    return info.changes > 0;
  }

  public async getAllQuestionnaireResults(filters?: {
    userId?: number;
    moduleId?: number | null;
  }): Promise<QuestionnaireResult[]> {
    const db = this.getDb();
    const conditions: string[] = [];
    const params: any[] = [];

    if (filters?.userId !== undefined) {
      conditions.push("r.user_id = ?");
      params.push(filters.userId);
    }
    if (filters?.moduleId !== undefined && filters?.moduleId !== null) {
      conditions.push("r.module_id = ?");
      params.push(filters.moduleId);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = db
      .prepare(`
        SELECT r.*, u.email as user_email, u.name as user_name
        FROM questionnaire_results r
        LEFT JOIN users u ON r.user_id = u.id
        ${whereClause}
        ORDER BY r.submitted_at DESC, r.id DESC
      `)
      .all(...params) as RawQuestionnaireResultRow[];

    return rows.map(mapQuestionnaireResultRow);
  }

  public async getQuestionnaireResultByIdempotencyKey(
    key: string,
  ): Promise<QuestionnaireResult | null> {
    const db = this.getDb();
    const row = db
      .prepare(`
        SELECT r.*, u.email as user_email, u.name as user_name
        FROM questionnaire_results r
        LEFT JOIN users u ON r.user_id = u.id
        WHERE r.idempotency_key = ?
        LIMIT 1
      `)
      .get(key) as RawQuestionnaireResultRow | undefined;
    return row ? mapQuestionnaireResultRow(row) : null;
  }

  public async getQuestionnaireResultByAttemptId(
    attemptId: number,
  ): Promise<QuestionnaireResult | null> {
    const db = this.getDb();
    const row = db
      .prepare(`
        SELECT r.*, u.email as user_email, u.name as user_name
        FROM questionnaire_results r
        LEFT JOIN users u ON r.user_id = u.id
        WHERE r.attempt_id = ?
        ORDER BY r.id DESC
        LIMIT 1
      `)
      .get(attemptId) as RawQuestionnaireResultRow | undefined;
    return row ? mapQuestionnaireResultRow(row) : null;
  }

  public async createQuestionnaireResult(
    data: CreateQuestionnaireResultInput,
  ): Promise<QuestionnaireResult> {
    const db = this.getDb();
    const submittedAt = data.submitted_at || new Date().toISOString();
    const percentage =
      data.score_percentage ??
      (data.total_questions > 0
        ? Math.round((data.correct_answers / data.total_questions) * 1000) / 10
        : 0);

    try {
      const info = db
        .prepare(`
          INSERT INTO questionnaire_results (
            user_id, module_id, attempt_id, idempotency_key,
            correct_answers, total_questions, score_percentage, answers, submitted_at
          ) VALUES (
            @user_id, @module_id, @attempt_id, @idempotency_key,
            @correct_answers, @total_questions, @score_percentage, @answers, @submitted_at
          )
        `)
        .run({
          user_id: data.user_id,
          module_id: data.module_id ?? null,
          attempt_id: data.attempt_id ?? null,
          idempotency_key: data.idempotency_key ?? null,
          correct_answers: data.correct_answers,
          total_questions: data.total_questions,
          score_percentage: percentage,
          answers: JSON.stringify(data.answers || []),
          submitted_at: submittedAt,
        });

      const row = db
        .prepare(`
          SELECT r.*, u.email as user_email, u.name as user_name
          FROM questionnaire_results r
          LEFT JOIN users u ON r.user_id = u.id
          WHERE r.id = ?
        `)
        .get(Number(info.lastInsertRowid)) as
        | RawQuestionnaireResultRow
        | undefined;

      if (!row) throw new Error("Failed to store questionnaire result");
      return mapQuestionnaireResultRow(row);
    } catch (err: any) {
      if (data.idempotency_key) {
        const existing = await this.getQuestionnaireResultByIdempotencyKey(
          data.idempotency_key,
        );
        if (existing) return existing;
      }
      throw err;
    }
  }

  public async deleteQuestionnaireResult(id: number): Promise<boolean> {
    const db = this.getDb();
    const info = db
      .prepare("DELETE FROM questionnaire_results WHERE id = ?")
      .run(id);
    return info.changes > 0;
  }

  public async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    this.schemaInitialized = false;
    this.lastSweepMs = 0;
  }
}
