import { Pool, PoolConfig } from "pg";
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

export class PostgresAdapter implements DatabaseAdapter {
  readonly dialect = "postgres" as const;
  private pool: Pool;
  private initPromise: Promise<void> | null = null;

  constructor(
    connectionString: string,
    ssl?: boolean | { rejectUnauthorized?: boolean },
  ) {
    const config: PoolConfig = {
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };

    if (ssl) {
      config.ssl = ssl;
    }

    this.pool = new Pool(config);

    // Error handling on idle client
    this.pool.on("error", (err) => {
      console.error("Unexpected error on idle PostgreSQL client:", err);
    });
  }

  public async init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initSchema();
    }
    return this.initPromise;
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
          object_id VARCHAR(255) NOT NULL,
          visited_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(attempt_id, module_id, object_id)
        );
        CREATE INDEX IF NOT EXISTS idx_object_visits_attempt_module ON object_visits(attempt_id, module_id);
      `);

      // Check if users table is empty and seed if needed
      const countRes = await client.query(
        "SELECT COUNT(*) as count FROM users",
      );
      const count = parseInt(countRes.rows[0]?.count || "0", 10);
      if (count === 0) {
        await this.seedInitialData(client);
      }
    } finally {
      client.release();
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
    const res = await this.pool.query("SELECT * FROM users ORDER BY id ASC");
    return res.rows.map((row: RawUserRow) => mapUserRow(row));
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

  public async getAllAttempts(): Promise<Attempt[]> {
    await this.init();
    await this.endStaleHeartbeatAttempts();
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

    return res.rows.map((row: RawAttemptRow) => {
      const attempt = mapAttemptRow(row);
      const attemptVisits = visitsByAttempt.get(attempt.id) ?? [];
      attempt.object_visits = groupObjectVisitsByModule(attemptVisits);
      return attempt;
    });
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
    const visitsRes = await this.pool.query(
      `SELECT * FROM object_visits WHERE attempt_id = $1 ORDER BY id ASC`,
      [id],
    );
    attempt.object_visits = groupObjectVisitsByModule(
      (visitsRes.rows as RawObjectVisitRow[]).map(mapObjectVisitRow),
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
    const res = await this.pool.query("DELETE FROM attempts WHERE id = $1", [
      id,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  public async dropAllAttempts(): Promise<boolean> {
    await this.init();
    await this.pool.query("DELETE FROM object_visits");
    await this.pool.query("DELETE FROM attempts");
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
    await this.init();
    const visitedAt = toUtcIsoString(input.visited_at) || new Date().toISOString();

    const insertRes = await this.pool.query(
      `
      INSERT INTO object_visits (
        attempt_id, user_id, module_id, object_id, visited_at
      ) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (attempt_id, module_id, object_id) DO NOTHING
      `,
      [
        input.attempt_id,
        input.user_id,
        input.module_id,
        input.object_id,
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

    const visit = mapObjectVisitRow(rowRes.rows[0] as RawObjectVisitRow);
    const summary = await this.getObjectVisitsByAttempt(
      input.attempt_id,
      input.module_id,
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
  ): Promise<AttemptObjectVisitsSummary> {
    await this.init();
    const res =
      moduleId !== undefined
        ? await this.pool.query(
            `SELECT * FROM object_visits WHERE attempt_id = $1 AND module_id = $2 ORDER BY id ASC`,
            [attemptId, moduleId],
          )
        : await this.pool.query(
            `SELECT * FROM object_visits WHERE attempt_id = $1 ORDER BY id ASC`,
            [attemptId],
          );

    const visits = (res.rows as RawObjectVisitRow[]).map(mapObjectVisitRow);
    return buildAttemptObjectVisitsSummary(attemptId, visits, moduleId);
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
    await this.pool.end();
  }
}
