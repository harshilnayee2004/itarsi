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
  // eslint-disable-next-line no-var
  var _userByIdCache:
    | Map<string, { user: User | null; expiresAt: number }>
    | undefined;
}

const ADAPTER_VERSION = "v9_perf_cache";
const USER_CACHE_TTL_MS = 30 * 1000;

function getCacheScopeKey(): string {
  const c = getDatabaseConfig();
  return `${c.dialect}::${c.connectionString || ""}::${c.filePath || ""}`;
}

export function invalidateUserCache(userId?: number): void {
  if (!global._userByIdCache) return;
  if (userId === undefined) {
    global._userByIdCache.clear();
    return;
  }
  const suffix = `::${userId}`;
  for (const key of Array.from(global._userByIdCache.keys())) {
    if (key.endsWith(suffix)) {
      global._userByIdCache.delete(key);
    }
  }
}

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
    invalidateUserCache();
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

export async function getUsersPaginated(options?: {
  page?: number;
  limit?: number;
  search?: string;
}): Promise<PaginatedResult<User> & { stats: UsersListStats }> {
  const adapter = getAdapter();
  return adapter.getUsersPaginated(options);
}

export async function getUserById(id: number): Promise<User | null> {
  const adapter = getAdapter();
  if (!global._userByIdCache) {
    global._userByIdCache = new Map();
  }
  const cacheKey = `${getCacheScopeKey()}::${id}`;
  const cached = global._userByIdCache.get(cacheKey);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.user;
  }

  const user = await adapter.getUserById(id);
  global._userByIdCache.set(cacheKey, {
    user,
    expiresAt: now + USER_CACHE_TTL_MS,
  });
  return user;
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const adapter = getAdapter();
  return adapter.getUserByEmail(email);
}

export async function createUser(
  userData: Omit<User, "id" | "last_login">,
): Promise<User> {
  const adapter = getAdapter();
  const created = await adapter.createUser(userData);
  invalidateUserCache(created.id);
  return created;
}

export async function updateUser(
  id: number,
  updates: Partial<User>,
): Promise<User | null> {
  const adapter = getAdapter();
  const updated = await adapter.updateUser(id, updates);
  invalidateUserCache(id);
  return updated;
}

export async function deleteUser(id: number): Promise<boolean> {
  const adapter = getAdapter();
  const deleted = await adapter.deleteUser(id);
  invalidateUserCache(id);
  return deleted;
}

// ----------------- ATTEMPTS CRUD -----------------

export async function getDashboardStats(options?: {
  userId?: number;
  tzOffsetMinutes?: number;
}): Promise<DashboardSummaryStats> {
  const adapter = getAdapter();
  return adapter.getDashboardStats(options);
}

export async function getAttemptsPaginated(options?: {
  page?: number;
  limit?: number;
  userId?: number;
  moduleId?: number;
  slim?: boolean;
  includeTelemetry?: boolean;
}): Promise<PaginatedResult<Attempt>> {
  const adapter = getAdapter();
  return adapter.getAttemptsPaginated(options);
}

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
  submodule_id?: string | null;
  object_id: string;
  object_name?: string | null;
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
  submoduleId?: string,
): Promise<AttemptObjectVisitsSummary> {
  const adapter = getAdapter();
  return adapter.getObjectVisitsByAttempt(attemptId, moduleId, submoduleId);
}

// ----------------- EQUIPMENT CATALOG -----------------

export async function syncEquipmentCatalog(input: {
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
  const adapter = getAdapter();
  return adapter.syncEquipmentCatalog(input);
}

export async function getEquipmentCatalog(filters?: {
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
  const adapter = getAdapter();
  return adapter.getEquipmentCatalog(filters);
}

// ----------------- MODULE SESSION ENTRIES -----------------

export async function upsertModuleSessionEntry(input: {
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
  const adapter = getAdapter();
  return adapter.upsertModuleSessionEntry(input);
}

export async function getModuleSessionEntries(filters: {
  user_id?: number;
  attempt_id?: number;
  module_id?: number;
  sub_module?: string;
}): Promise<{
  entries: ModuleSessionEntry[];
  modules: ModuleSessionSummary[];
}> {
  const adapter = getAdapter();
  return adapter.getModuleSessionEntries(filters);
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
