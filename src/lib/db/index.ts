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
import { DatabaseAdapter, DatabaseConfig, DatabaseDialect } from "./types";
import { getDatabaseConfig } from "./config";
import { SqliteAdapter } from "./sqlite";
import { PostgresAdapter } from "./postgres";
import { verifyPassword, hashPassword } from "./utils";

declare global {
  // eslint-disable-next-line no-var
  var _crewDbAdapter: DatabaseAdapter | undefined;
  // eslint-disable-next-line no-var
  var _crewDbConfig: DatabaseConfig | undefined;
}

const ADAPTER_VERSION = "v8_itarsi_modules";

export function getAdapter(): DatabaseAdapter {
  const config = getDatabaseConfig();

  // If dialect or connection string changed dynamically, re-instantiate
  if (
    !global._crewDbAdapter ||
    (global as any)._crewDbVersion !== ADAPTER_VERSION ||
    global._crewDbConfig?.dialect !== config.dialect ||
    global._crewDbConfig?.connectionString !== config.connectionString ||
    global._crewDbConfig?.filePath !== config.filePath
  ) {
    if (config.dialect === "postgres" && config.connectionString) {
      global._crewDbAdapter = new PostgresAdapter(
        config.connectionString,
        config.ssl,
      );
    } else {
      global._crewDbAdapter = new SqliteAdapter(
        config.filePath || "firozpur_railway_sim.db",
      );
    }
    global._crewDbConfig = config;
    (global as any)._crewDbVersion = ADAPTER_VERSION;
  }

  return global._crewDbAdapter;
}

export function getDatabaseDialect(): DatabaseDialect {
  return getDatabaseConfig().dialect;
}

// ----------------- USERS CRUD -----------------

export async function getAllUsers(): Promise<User[]> {
  const adapter = getAdapter();
  return adapter.getAllUsers();
}

export async function getUserById(id: number): Promise<User | null> {
  const adapter = getAdapter();
  return adapter.getUserById(id);
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const adapter = getAdapter();
  return adapter.getUserByEmail(email);
}

export async function createUser(
  userData: Omit<User, "id" | "last_login">,
): Promise<User> {
  const adapter = getAdapter();
  return adapter.createUser(userData);
}

export async function updateUser(
  id: number,
  updates: Partial<User>,
): Promise<User | null> {
  const adapter = getAdapter();
  return adapter.updateUser(id, updates);
}

export async function deleteUser(id: number): Promise<boolean> {
  const adapter = getAdapter();
  return adapter.deleteUser(id);
}

// ----------------- ATTEMPTS CRUD -----------------

export async function getAllAttempts(): Promise<Attempt[]> {
  const adapter = getAdapter();
  return adapter.getAllAttempts();
}

export async function getAttemptById(id: number): Promise<Attempt | null> {
  const adapter = getAdapter();
  return adapter.getAttemptById(id);
}

export async function getLatestRunningAttempt(
  userId: number,
  moduleId?: number,
): Promise<Attempt | null> {
  const adapter = getAdapter();
  return adapter.getLatestRunningAttempt(userId, moduleId);
}

export async function createAttempt(
  attemptData: Omit<Attempt, "id">,
): Promise<Attempt> {
  const adapter = getAdapter();
  return adapter.createAttempt(attemptData);
}

export async function updateAttempt(
  id: number,
  updates: Partial<Attempt>,
): Promise<Attempt | null> {
  const adapter = getAdapter();
  return adapter.updateAttempt(id, updates);
}

export async function recordAttemptHeartbeat(
  id: number,
  seenAtIso?: string,
): Promise<{ updated: boolean; attempt: Attempt | null }> {
  const adapter = getAdapter();
  return adapter.recordAttemptHeartbeat(id, seenAtIso);
}

export async function endStaleHeartbeatAttempts(
  maxIdleMs = 2 * 60 * 1000,
): Promise<
  Array<{
    id: number;
    oldStatus: string;
    newStatus: string;
    lastSeenAt: string;
  }>
> {
  const adapter = getAdapter();
  return adapter.endStaleHeartbeatAttempts(maxIdleMs);
}

export async function deleteAttempt(id: number): Promise<boolean> {
  const adapter = getAdapter();
  return adapter.deleteAttempt(id);
}

export async function dropAllAttempts(): Promise<boolean> {
  const adapter = getAdapter();
  return adapter.dropAllAttempts();
}

// ----------------- OBJECT VISITS -----------------

export async function recordObjectVisit(input: {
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
  const adapter = getAdapter();
  return adapter.recordObjectVisit(input);
}

export async function getObjectVisitsByAttempt(
  attemptId: number,
  moduleId?: number,
): Promise<AttemptObjectVisitsSummary> {
  const adapter = getAdapter();
  return adapter.getObjectVisitsByAttempt(attemptId, moduleId);
}

// ----------------- PASSWORD RESET OTP & TOKENS -----------------

export async function checkPasswordResetRateLimit(
  email: string,
): Promise<{ allowed: boolean; retryAfterSeconds?: number; reason?: string }> {
  const adapter = getAdapter();
  return adapter.checkPasswordResetRateLimit(email);
}

export async function createPasswordResetOtp(
  email: string,
  otpHash: string,
  expiresAt: Date,
): Promise<void> {
  const adapter = getAdapter();
  return adapter.createPasswordResetOtp(email, otpHash, expiresAt);
}

export async function verifyOtpAndGenerateResetToken(
  email: string,
  otpHash: string,
  resetTokenHash: string,
  resetTokenExpiresAt: Date,
): Promise<{ success: boolean; error?: string; remainingAttempts?: number }> {
  const adapter = getAdapter();
  return adapter.verifyOtpAndGenerateResetToken(
    email,
    otpHash,
    resetTokenHash,
    resetTokenExpiresAt,
  );
}

export async function verifyAndConsumeResetToken(
  email: string,
  resetTokenHash: string,
): Promise<boolean> {
  const adapter = getAdapter();
  return adapter.verifyAndConsumeResetToken(email, resetTokenHash);
}

// ----------------- QUESTIONNAIRE CRUD -----------------

export async function getAllQuestions(options?: {
  activeOnly?: boolean;
  moduleId?: number | null;
  submoduleId?: string | null;
  language?: "en" | "hi";
}): Promise<Question[]> {
  const adapter = getAdapter();
  return adapter.getAllQuestions(options);
}

export async function getQuestionById(id: number): Promise<Question | null> {
  const adapter = getAdapter();
  return adapter.getQuestionById(id);
}

export async function createQuestion(
  data: CreateQuestionInput,
): Promise<Question> {
  const adapter = getAdapter();
  return adapter.createQuestion(data);
}

export async function updateQuestion(
  id: number,
  updates: Partial<CreateQuestionInput>,
): Promise<Question | null> {
  const adapter = getAdapter();
  return adapter.updateQuestion(id, updates);
}

export async function deleteQuestion(id: number): Promise<boolean> {
  const adapter = getAdapter();
  return adapter.deleteQuestion(id);
}

export async function getAllQuestionnaireResults(filters?: {
  userId?: number;
  moduleId?: number | null;
}): Promise<QuestionnaireResult[]> {
  const adapter = getAdapter();
  return adapter.getAllQuestionnaireResults(filters);
}

export async function getQuestionnaireResultByIdempotencyKey(
  key: string,
): Promise<QuestionnaireResult | null> {
  const adapter = getAdapter();
  return adapter.getQuestionnaireResultByIdempotencyKey(key);
}

export async function getQuestionnaireResultByAttemptId(
  attemptId: number,
): Promise<QuestionnaireResult | null> {
  const adapter = getAdapter();
  return adapter.getQuestionnaireResultByAttemptId(attemptId);
}

export async function createQuestionnaireResult(
  data: CreateQuestionnaireResultInput,
): Promise<QuestionnaireResult> {
  const adapter = getAdapter();
  return adapter.createQuestionnaireResult(data);
}

export async function deleteQuestionnaireResult(id: number): Promise<boolean> {
  const adapter = getAdapter();
  return adapter.deleteQuestionnaireResult(id);
}

// Re-export utilities and types
export { verifyPassword, hashPassword, getDatabaseConfig };
export * from "./types";
