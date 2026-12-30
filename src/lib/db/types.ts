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

export type DatabaseDialect = "postgres" | "sqlite";

export interface DatabaseConfig {
  dialect: DatabaseDialect;
  connectionString?: string;
  filePath?: string;
  ssl?: boolean | { rejectUnauthorized?: boolean };
}

export interface RawUserRow {
  id: number;
  email: string;
  role: string;
  status: boolean | number;
  last_login: string | Date | null;
  password?: string | null;
  name?: string | null;
  division?: string | null;
  designation?: string | null;
  interior_module_allowed?: boolean | number;
  cab_familiarization_allowed?: boolean | number;
  exterior_module_allowed?: boolean | number;
  exterior_top_view_allowed?: boolean | number;
  exterior_right_view_allowed?: boolean | number;
  exterior_front_view_allowed?: boolean | number;
  exterior_under_frame_view_allowed?: boolean | number;
  starting_procedure_allowed?: boolean | number;
  starting_procedure_mode_allowed?: boolean | number;
  node_information_allowed?: boolean | number;
  node_animation_mode_allowed?: boolean | number;
  machine_room_allowed?: boolean | number;
  machine_room_1_allowed?: boolean | number;
  machine_room_2_allowed?: boolean | number;
}

export interface RawAttemptRow {
  id: number;
  attempt_number?: number;
  user_id: number;
  user_email?: string | null;
  user_name?: string | null;
  user_division?: string | null;
  user_designation?: string | null;
  module_id: number;
  module_name?: string | null;
  attempt_status?: string | null;
  assessment_result?: string | null;
  result?: string | null;
  score?: number | null;
  steps?: string | any | null;
  performance?: string | any | null;
  mistakes?: string | any | null;
  started_at: string | Date;
  ended_at?: string | Date | null;
  completed_at?: string | Date | null;
  last_seen_at?: string | Date | null;
  end_reason?: string | null;
}

export interface DatabaseAdapter {
  readonly dialect: DatabaseDialect;
  init(): Promise<void>;
  getAllUsers(): Promise<User[]>;
  getUserById(id: number): Promise<User | null>;
  getUserByEmail(email: string): Promise<User | null>;
  createUser(userData: Omit<User, "id" | "last_login">): Promise<User>;
  updateUser(id: number, updates: Partial<User>): Promise<User | null>;
  deleteUser(id: number): Promise<boolean>;
  getAllAttempts(): Promise<Attempt[]>;
  getAttemptById(id: number): Promise<Attempt | null>;
  getLatestRunningAttempt(
    userId: number,
    moduleId?: number,
  ): Promise<Attempt | null>;
  createAttempt(attemptData: Omit<Attempt, "id">): Promise<Attempt>;
  updateAttempt(
    id: number,
    updates: Partial<Attempt>,
  ): Promise<Attempt | null>;
  recordAttemptHeartbeat(
    id: number,
    seenAtIso?: string,
  ): Promise<{ updated: boolean; attempt: Attempt | null }>;
  endStaleHeartbeatAttempts(
    maxIdleMs?: number,
  ): Promise<
    Array<{
      id: number;
      oldStatus: string;
      newStatus: string;
      lastSeenAt: string;
    }>
  >;
  deleteAttempt(id: number): Promise<boolean>;
  dropAllAttempts(): Promise<boolean>;
  recordObjectVisit(input: {
    attempt_id: number;
    user_id: number;
    module_id: number;
    object_id: string;
    visited_at?: string;
  }): Promise<{
    inserted: boolean;
    visit: ObjectVisit;
    summary: AttemptObjectVisitsSummary;
  }>;
  getObjectVisitsByAttempt(
    attemptId: number,
    moduleId?: number,
  ): Promise<AttemptObjectVisitsSummary>;
  checkPasswordResetRateLimit(
    email: string,
  ): Promise<{ allowed: boolean; retryAfterSeconds?: number; reason?: string }>;
  createPasswordResetOtp(
    email: string,
    otpHash: string,
    expiresAt: Date,
  ): Promise<void>;
  verifyOtpAndGenerateResetToken(
    email: string,
    otpHash: string,
    resetTokenHash: string,
    resetTokenExpiresAt: Date,
  ): Promise<{ success: boolean; error?: string; remainingAttempts?: number }>;
  verifyAndConsumeResetToken(
    email: string,
    resetTokenHash: string,
  ): Promise<boolean>;
  getAllQuestions(options?: {
    activeOnly?: boolean;
    moduleId?: number | null;
    submoduleId?: string | null;
    language?: "en" | "hi";
  }): Promise<Question[]>;
  getQuestionById(id: number): Promise<Question | null>;
  createQuestion(data: CreateQuestionInput): Promise<Question>;
  updateQuestion(
    id: number,
    updates: Partial<CreateQuestionInput>,
  ): Promise<Question | null>;
  deleteQuestion(id: number): Promise<boolean>;
  getAllQuestionnaireResults(filters?: {
    userId?: number;
    moduleId?: number | null;
  }): Promise<QuestionnaireResult[]>;
  getQuestionnaireResultByIdempotencyKey(
    key: string,
  ): Promise<QuestionnaireResult | null>;
  getQuestionnaireResultByAttemptId(
    attemptId: number,
  ): Promise<QuestionnaireResult | null>;
  createQuestionnaireResult(
    data: CreateQuestionnaireResultInput,
  ): Promise<QuestionnaireResult>;
  deleteQuestionnaireResult(id: number): Promise<boolean>;
  close(): Promise<void>;
}

export interface RawQuestionRow {
  id: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string;
  language?: string | null;
  module_id: number | null;
  submodule_id?: string | null;
  is_active: boolean | number;
  created_at: string | Date;
  updated_at: string | Date;
}

export interface RawQuestionnaireResultRow {
  id: number;
  user_id: number;
  user_email?: string | null;
  user_name?: string | null;
  module_id: number | null;
  attempt_id?: number | null;
  idempotency_key?: string | null;
  correct_answers: number;
  total_questions: number;
  score_percentage: number;
  answers?: string | any | null;
  submitted_at: string | Date;
}

export interface RawObjectVisitRow {
  id: number;
  attempt_id: number;
  user_id: number;
  module_id: number;
  object_id: string;
  visited_at: string | Date;
}
