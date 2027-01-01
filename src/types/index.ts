export interface SubModuleInfo {
  id: string;
  name: string;
  key: string;
  permissionField: keyof UserModulePermissions;
}

export interface ModuleInfo {
  id: number;
  key: string;
  name: string;
  permissionField: keyof UserModulePermissions;
  total_objects?: number;
  submodules: SubModuleInfo[];
}

export interface ObjectVisit {
  id: number;
  attempt_id: number;
  user_id: number;
  module_id: number;
  submodule_id?: string | null;
  object_name?: string | null;
  equipment_name?: string | null;
  display_name?: string;
  object_id: string;
  visited_at: string;
}

export interface VisitedObjectItem {
  object_id: string;
  object_name?: string | null;
  equipment_name: string | null;
  display_name: string;
  submodule_id: string | null;
  visited_at: string;
}

export interface ModuleObjectVisitSummary {
  module_id: number;
  module_name: string;
  submodule_id: string | null;
  submodule_name?: string | null;
  visited_count: number;
  total_objects: number | null;
  visited_object_ids: string[];
  visited_objects: VisitedObjectItem[];
}

export interface AttemptObjectVisitsSummary {
  attempt_id: number;
  module_id: number | null;
  module_name: string | null;
  submodule_id: string | null;
  visited_count: number;
  total_objects: number | null;
  visited_object_ids: string[];
  visited_objects: VisitedObjectItem[];
  by_module: ModuleObjectVisitSummary[];
  by_submodule: ModuleObjectVisitSummary[];
  visits: ObjectVisit[];
}

export interface EquipmentCatalogItem {
  id: number;
  object_id: string;
  equipment_name: string | null;
  module_id: number;
  main_module: string;
  submodule_id: string;
  sub_module_name?: string | null;
  is_eligible: boolean;
  catalog_version: string | null;
  created_at: string;
  updated_at: string;
}

export interface EquipmentCatalogSyncLog {
  id: number;
  catalog_version: string;
  synced_at: string;
  synced_by: string | null;
  source?: string | null;
  total_items: number;
  eligible_items: number;
  created_count?: number;
  updated_count?: number;
  unchanged_count?: number;
  marked_ineligible_count?: number;
}

export interface SubmoduleCatalogTotal {
  module_id: number;
  main_module: string;
  submodule_id: string;
  eligible_count: number;
  total_count: number;
  is_synced?: boolean;
}

export interface ModuleSessionEntry {
  id: number;
  entry_id: string;
  user_id: number;
  attempt_id: number;
  module_id: number | null;
  main_module: string;
  sub_module: string;
  entry_sequence: number;
  entry_timestamp_utc: string;
  exit_timestamp_utc: string | null;
  duration_seconds: number | null;
  is_open: boolean;
  closed_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface ModuleSessionSummary {
  module_id: number | null;
  main_module: string;
  sub_module: string;
  entry_count: number;
  total_duration_seconds: number | null;
}

export interface UserModulePermissions {
  interior_module_allowed?: boolean;
  cab_familiarization_allowed?: boolean;

  exterior_module_allowed?: boolean;
  exterior_top_view_allowed?: boolean;
  exterior_right_view_allowed?: boolean;
  exterior_front_view_allowed?: boolean;
  exterior_under_frame_view_allowed?: boolean;

  starting_procedure_allowed?: boolean;
  starting_procedure_mode_allowed?: boolean;

  node_information_allowed?: boolean;
  node_animation_mode_allowed?: boolean;

  machine_room_allowed?: boolean;
  machine_room_1_allowed?: boolean;
  machine_room_2_allowed?: boolean;
}

export type UserRole = "admin" | "crew" | "user";

export interface User extends UserModulePermissions {
  id: number;
  email: string; // Used as Crew ID for crew/user roles
  role: UserRole;
  status: boolean;
  last_login: string | null;
  password?: string;
  name?: string | null;
  division?: string | null;
  designation?: string | null;
}

export interface PerformanceMetrics {
  yellow_recognition?: boolean | string;
  reaction_time_sec?: number;
  reaction_time_seconds?: number;
  speed_control?: boolean | string;
  braking_control?: boolean | string;
  horn?: boolean | string;
  horn_usage?: boolean | string;
  twb_home_signal_stop?: boolean | string;
  ldh_home_stop?: boolean | string;
  station_stop?: boolean | string;
  signal_observation?: boolean | string;
  driver_reaction?: boolean | string;
  brake_application?: boolean | string;
  max_speed_limit?: boolean | string;
  brake_regen_response?: boolean | string;
  red_signal_response?: boolean | string;
  restricted_speed_control?: boolean | string;
  train_control?: boolean | string;
  firecracker_reaction?: boolean | string;
  brake_speed_reduction?: boolean | string;
  collision_or_safe_stop?: boolean | string;
}

export interface TelemetryMetrics {
  max_speed_kph?: number;
  avg_speed_kph?: number;
  speed_limit_kph?: number;
  brake_applications_count?: number;
  emergency_brake_count?: number;
  harsh_braking_events?: number;
  service_brake_used?: boolean;
  emergency_brake_used?: boolean;
  horn_used?: boolean;
}

export interface LCGateScoresBreakdown {
  horn_score?: number;
  signal_observation_score?: number;
  driver_reaction_score?: number;
  brake_application_score?: number;
  speed_control_score?: number;
  // Legacy aliases
  max_speed_limit_score?: number;
  signal_speed_control_score?: number;
  brake_regen_score?: number;
  red_signal_score?: number;
  restricted_speed_score?: number;
}
export type Module2ScoresBreakdown = LCGateScoresBreakdown;

export interface LCGateMarksBreakdown {
  hornMarks: number;
  hornMaxMarks: number;
  signalMarks: number;
  signalMaxMarks: number;
  reactionMarks: number;
  reactionMaxMarks: number;
  brakeMarks: number;
  brakeMaxMarks: number;
  speedMarks: number;
  speedMaxMarks: number;
}
export type Module2MarksBreakdown = LCGateMarksBreakdown;

export interface Procedure10StageMarksBreakdown {
  starterSignalDeparture: number;
  starterSignalDepartureMax: number;
  firstDoubleYellowSpeed: number;
  firstDoubleYellowSpeedMax: number;
  firstYellowSpeed: number;
  firstYellowSpeedMax: number;
  firstRedFullStop: number;
  firstRedFullStopMax: number;
  waiting20SecondsAtRed: number;
  waiting20SecondsAtRedMax: number;
  lowSpeedSection: number;
  lowSpeedSectionMax: number;
  secondDoubleYellowSpeed: number;
  secondDoubleYellowSpeedMax: number;
  secondYellowSpeed: number;
  secondYellowSpeedMax: number;
  finalObservation: number;
  finalObservationMax: number;
  accidentPreventionSafeStop: number;
  accidentPreventionSafeStopMax: number;
}
export type Module3MarksBreakdown = Procedure10StageMarksBreakdown;
export type Module5MarksBreakdown = Procedure10StageMarksBreakdown;

export interface DerailmentScoresBreakdown {
  firecracker_reaction_score: number;
  brake_speed_reduction_score: number;
  horn_score: number;
  max_speed_limit_score: number;
  train_control_score: number;
  collision_safe_stop_score: number;
  fog_weather_deduction?: number;
  speed_control_score?: number;
  collision_score?: number;
}
export type Module4ScoresBreakdown = DerailmentScoresBreakdown;

export interface SPADScoresBreakdown {
  yellow_recognition_score: number;
  horn_usage_score: number;
  reaction_time_score: number;
  max_speed_limit_score: number;
  yellow_speed_control_score: number;
  braking_control_score: number;
  red_signal_stop_score: number;
}
export type Module1ScoresBreakdown = SPADScoresBreakdown;

export interface SignalRecord {
  signal_name: string;
  aspect: "Green" | "DoubleYellow" | "Yellow" | "Red" | string;
  entry_speed_kph: number;
  exit_speed_kph: number;
  speed_reduction_kph: number;
  reaction_time_seconds: number;
  brake_used: boolean;
  regen_used: boolean;
  speed_compliant: boolean;
}

export interface RearCollisionScoresBreakdown {
  signal_observation_score: number;
  max_speed_limit_score: number;
  signal_speed_control_score: number;
  brake_regen_score: number;
  red_signal_score: number;
  restricted_speed_score: number;
}
export type Module3ScoresBreakdown = RearCollisionScoresBreakdown;

export interface ModifiedSemiAutoScoresBreakdown {
  max_speed_limit_score?: number;
  double_yellow_speed_score?: number;
  signal_speed_control_score?: number;
  red_signal_score?: number;
  restricted_speed_score?: number;
  brake_regen_score?: number;
  // Legacy aliases
  signal_observation_score?: number;
  speed_control_score?: number;
}
export type BlockSignallingScoresBreakdown = ModifiedSemiAutoScoresBreakdown;
export type Module5ScoresBreakdown = ModifiedSemiAutoScoresBreakdown;

export interface Mistake {
  type?: string;
  description?: string;
  penalty?: number;
}

export interface AttemptSummary {
  result?: string;
  score?: number;
  is_passed?: boolean;
  critical_failure?: boolean;
  critical_failure_reason?: string;
  safe_stop_detected?: boolean;
  collision_detected?: boolean;
}

export type AttemptStatus = "Running" | "Ended" | "Attempting" | "Completed" | "Failed" | "Created" | string;

export type AttemptEndReason = "submitted" | "interrupted" | "timeout";

export interface Attempt {
  id: number;
  user_id: number;
  user_email: string;
  user_name?: string | null;
  user_division?: string | null;
  user_designation?: string | null;
  session_id?: string;
  module_id: number;
  module_name: string;
  moduleName?: string;
  attempt_status: AttemptStatus;
  assessment_result: "PASS" | "FAIL" | "IN PROGRESS" | "FAIL_SPAD" | string;
  result: "PASS" | "FAIL" | "IN PROGRESS" | "FAIL_SPAD" | string;
  score: number;
  totalMarks?: number;
  maxMarks?: number;
  percentage?: number;
  passed?: boolean;
  assessmentStatus?: string;
  
  summary?: AttemptSummary;
  performance?: PerformanceMetrics;
  telemetry?: TelemetryMetrics;
  scores_breakdown?: SPADScoresBreakdown | LCGateScoresBreakdown | RearCollisionScoresBreakdown | DerailmentScoresBreakdown | BlockSignallingScoresBreakdown | any;
  marksBreakdown?: LCGateMarksBreakdown | Procedure10StageMarksBreakdown | any;
  performances?: string[];
  mistakes: (Mistake | string)[];
  signal_records?: any[];
  
  started_at: string;
  completed_at?: string | null;
  completedAt?: string | null;
  last_seen_at?: string | null;
  lastSeenAt?: string | null;
  end_reason?: AttemptEndReason | string | null;
  endReason?: AttemptEndReason | string | null;
  object_visits?: ModuleObjectVisitSummary[];
  module_sessions?: ModuleSessionSummary[];
  timestamp?: string;
  raw_data?: any;
}

export interface DashboardCounts {
  users: number;
  attempts: number;
  registered_users: User[];
}

export interface AttemptStats7Days {
  labels: string[];
  counts: number[];
  recent_attempts: Attempt[];
}

export interface UserModuleStats {
  module_id: number;
  module_name: string;
  total_attempts: number;
  daily_attempt_counts: number[];
}

export interface UserDashboardStats {
  labels: string[];
  modules_data: UserModuleStats[];
  total_attempts: number;
  total_successful: number;
  total_failed: number;
  recent_attempts: Attempt[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface UsersListStats {
  total_users: number;
  active_users: number;
  admin_count: number;
  crew_count: number;
}

export interface DashboardSummaryStats {
  total_users: number;
  active_users: number;
  total_attempts: number;
  total_successful: number;
  total_failed: number;
  running_attempts: number;
  labels: string[];
  recent_attempts_7_days: number;
  module_stats: UserModuleStats[];
  modules_data: UserModuleStats[];
}

export type QuestionOptionKey = "A" | "B" | "C" | "D";

export type QuestionLanguage = "en" | "hi";

export interface Question {
  id: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: QuestionOptionKey;
  language: QuestionLanguage;
  module_id: number | null;
  submodule_id?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateQuestionInput {
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: QuestionOptionKey;
  language?: QuestionLanguage;
  module_id?: number | null;
  submodule_id?: string | null;
  is_active?: boolean;
}

export interface QuestionnaireAnswerRecord {
  question_id: number;
  selected_option: QuestionOptionKey;
  correct_option?: QuestionOptionKey;
  is_correct?: boolean;
}

export interface QuestionnaireResult {
  id: number;
  user_id: number;
  user_email: string;
  user_name?: string | null;
  module_id: number | null;
  attempt_id?: number | null;
  idempotency_key?: string | null;
  correct_answers: number;
  total_questions: number;
  score_percentage: number;
  answers: QuestionnaireAnswerRecord[];
  submitted_at: string;
}

export interface CreateQuestionnaireResultInput {
  user_id: number;
  module_id?: number | null;
  attempt_id?: number | null;
  idempotency_key?: string | null;
  correct_answers: number;
  total_questions: number;
  score_percentage?: number;
  answers?: QuestionnaireAnswerRecord[];
  submitted_at?: string;
}


