import Database from "better-sqlite3";
import {
  User,
  Attempt,
  ObjectVisit,
  AttemptObjectVisitsSummary,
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
  RawQuestionRow,
  RawQuestionnaireResultRow,
} from "./types";
import {
  mapUserRow,
  mapAttemptRow,
  mapObjectVisitRow,
  groupObjectVisitsByModule,
  buildAttemptObjectVisitsSummary,
  mapQuestionRow,
  mapQuestionnaireResultRow,
  resolveUserPermissions,
  hashPassword,
  toUtcIsoString,
  isRunningAttemptStatusValue,
} from "./utils";
import { ALL_MODULE_PERMISSION_FIELDS } from "../constants";
import { DEFAULT_SEED_USERS } from "./seed";

export class SqliteAdapter implements DatabaseAdapter {
  readonly dialect = "sqlite" as const;
  private db: Database.Database | null = null;
  private filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private getDb(): Database.Database {
    if (!this.db) {
      this.db = new Database(this.filePath);
      this.db.pragma("journal_mode = WAL");
      this.db.pragma("foreign_keys = ON");
      this.initSchema();
    }
    return this.db;
  }

  public async init(): Promise<void> {
    const alreadyOpen = Boolean(this.db);
    this.getDb();
    if (alreadyOpen) {
      this.initSchema();
    }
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
        object_id TEXT NOT NULL,
        visited_at DATETIME NOT NULL,
        UNIQUE(attempt_id, module_id, object_id)
      );

      CREATE INDEX IF NOT EXISTS idx_object_visits_attempt_module
        ON object_visits(attempt_id, module_id);
    `);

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

    // Seed if empty
    const countRow = this.db
      .prepare("SELECT COUNT(*) as cnt FROM users")
      .get() as { cnt: number };
    if (countRow && countRow.cnt === 0) {
      this.seedInitialData();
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
      .prepare("SELECT * FROM users ORDER BY id ASC")
      .all() as RawUserRow[];
    return rows.map(mapUserRow);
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

  public async getAllAttempts(): Promise<Attempt[]> {
    this.sweepStaleHeartbeatAttemptsSync();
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

    return rows.map((row) => {
      const attempt = mapAttemptRow(row);
      const attemptVisits = visitsByAttempt.get(attempt.id) ?? [];
      attempt.object_visits = groupObjectVisitsByModule(attemptVisits);
      return attempt;
    });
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
    const visitRows = db
      .prepare(`SELECT * FROM object_visits WHERE attempt_id = ? ORDER BY id ASC`)
      .all(id) as RawObjectVisitRow[];
    attempt.object_visits = groupObjectVisitsByModule(
      visitRows.map(mapObjectVisitRow),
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
    const info = db.prepare("DELETE FROM attempts WHERE id = ?").run(id);
    return info.changes > 0;
  }

  public async dropAllAttempts(): Promise<boolean> {
    const db = this.getDb();
    db.prepare("DELETE FROM object_visits").run();
    db.prepare("DELETE FROM attempts").run();
    return true;
  }

  public async recordObjectVisit(input: {
    attempt_id: number;
    user_id: number;
    module_id: number;
    object_id: string;
    visited_at?: string;
  }): Promise<{
    inserted: boolean;
    visit: ObjectVisit;
    summary: AttemptObjectVisitsSummary;
  }> {
    const db = this.getDb();
    const visitedAt = toUtcIsoString(input.visited_at) || new Date().toISOString();

    const info = db
      .prepare(`
        INSERT OR IGNORE INTO object_visits (
          attempt_id, user_id, module_id, object_id, visited_at
        ) VALUES (
          @attempt_id, @user_id, @module_id, @object_id, @visited_at
        )
      `)
      .run({
        attempt_id: input.attempt_id,
        user_id: input.user_id,
        module_id: input.module_id,
        object_id: input.object_id,
        visited_at: visitedAt,
      });

    const row = db
      .prepare(`
        SELECT * FROM object_visits
        WHERE attempt_id = ? AND module_id = ? AND object_id = ?
        LIMIT 1
      `)
      .get(input.attempt_id, input.module_id, input.object_id) as RawObjectVisitRow;

    const visit = mapObjectVisitRow(row);
    const summary = await this.getObjectVisitsByAttempt(
      input.attempt_id,
      input.module_id,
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

    const visits = rows.map(mapObjectVisitRow);
    return buildAttemptObjectVisitsSummary(attemptId, visits, moduleId);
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
  }
}
