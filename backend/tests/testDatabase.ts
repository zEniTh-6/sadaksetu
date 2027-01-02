import path from "node:path";
import { loadConfig, readEnv, type Config } from "../src/config";
import { runMigrations } from "../src/db/migrations";
import { openPool, withTransaction } from "../src/db/pool";

// So that the settings of a developer do not change the results.
const PRIORITY_ENV = {
  PRIORITY_NAME_HIGH: "High",
  PRIORITY_NAME_NORMAL: "Normal",
  PRIORITY_NAME_LOW: "Low",
  PRIORITY_HIGH_FROM: "50",
  PRIORITY_NORMAL_FROM: "20",
  PRIORITY_POINTS_AI_RISK: "50",
  PRIORITY_POINTS_SUPPORTERS: "25",
  PRIORITY_POINTS_TIME_SPREAD: "15",
  PRIORITY_POINTS_SENSITIVE: "30",
  PRIORITY_POINTS_RECURRING: "20",
  PRIORITY_FULL_SUPPORTERS: "20",
  PRIORITY_FULL_SPREAD_DAYS: "7",
  NEW_ACCOUNT_DAYS: "7",
  NEW_ACCOUNT_LIMIT: "5",
  SENSITIVE_RADIUS_M: "150",
  SENSITIVE_MIN_PRIORITY: "",
};

export function testConfig(env: NodeJS.ProcessEnv): Config {
  const { DB_USER, DB_TEST_USER, DB_TEST_PASSWORD } = env;
  if (!DB_TEST_USER || !DB_TEST_PASSWORD) {
    throw new Error("Set DB_TEST_USER and DB_TEST_PASSWORD to run the tests");
  }
  if (DB_TEST_USER.toUpperCase() === DB_USER?.toUpperCase()) {
    throw new Error("DB_TEST_USER must be a different user from DB_USER");
  }
  return loadConfig({
    ...env,
    NODE_ENV: "production",
    DB_USER: DB_TEST_USER,
    DB_PASSWORD: DB_TEST_PASSWORD,
    JWT_SECRET: "a secret that is only used by the tests",
    ACCESS_TOKEN_MINUTES: "15",
    REFRESH_TOKEN_DAYS: "30",
    TRUST_PROXY_HOPS: "0",
    MAX_PHOTO_MB: "1",
    REPORTS_PER_HOUR: "5",
    DUPLICATE_RADIUS_M: "50",
    DUPLICATE_TEXT_FROM: "0.6",
    DUPLICATE_PHOTO_BITS: "10",
    DUPLICATE_MIN_TEXT: "15",
    RECURRENCE_RADIUS_M: "50",
    RECURRENCE_WINDOW_DAYS: "90",
    AI_URL: "",
    AI_JOB_ATTEMPTS: "3",
    BOUNDARY_MARGIN_M: "500",
    // Most tests use fixed times. The tests of these limits set their own.
    CLOCK_LIMIT_MINUTES: "100000000",
    PHOTO_AGE_LIMIT_HOURS: "100000000",
    JOB_MAX_ATTEMPTS: "3",
    LOCATION_MISMATCH_M: "100",
    LOCATION_ACCURACY_FACTOR: "1.5",
    GOOD_ACCURACY_M: "50",
    ...PRIORITY_ENV,
    SLA_WORKING_DAYS_HIGH: "2",
    SLA_WORKING_DAYS_NORMAL: "7",
    SLA_WORKING_DAYS_LOW: "15",
    WEEKLY_DAYS_OFF: "SUNDAY",
    PROGRESS_CHECK_HOUR: "20",
    MAX_REPAIR_PHOTOS: "3",
    MAX_SITE_PHOTOS: "2",
    ASSIGNER_MAY_VERIFY: "true",
    ADMIN_MAY_CHANGE_JOBS: "false",
    FEEDBACK_WINDOW_DAYS: "14",
    VOICE_ENABLED: "true",
    VOICE_MAX_SECONDS: "60",
    VOICE_WAIT_SECONDS: "1",
    VOICE_TEXTS_PER_HOUR: "5",
    TRACK_RECORD_MONTHS: "12",
    TRACK_RECORD_MIN_CASES: "5",
    ROUTE_LOCATION_AGE_MINUTES: "10",
    ROUTE_LOCATION_ERROR_M: "500",
    FIXED_RECENTLY_DAYS: "30",
  });
}

export function loadTestConfig(): Config {
  return testConfig(readEnv());
}

export async function openTestDatabase(): Promise<void> {
  await openPool(loadTestConfig().db);
  await runMigrations(path.join(__dirname, "../migrations"));
}

export async function deleteTestData(): Promise<void> {
  await withTransaction(async (connection) => {
    await connection.execute("DELETE FROM audit_log");
    await connection.execute("DELETE FROM jobs");
    await connection.execute("DELETE FROM idempotency_keys");
    await connection.execute("DELETE FROM notifications");
    await connection.execute("DELETE FROM calendar_periods");
    await connection.execute("DELETE FROM priority_decisions");
    await connection.execute("DELETE FROM issue_links");
    await connection.execute("DELETE FROM text_scores");
    await connection.execute("DELETE FROM ai_results");
    await connection.execute("DELETE FROM issue_supports");
    await connection.execute("DELETE FROM issue_status_history");
    await connection.execute("DELETE FROM issue_flags");
    await connection.execute("DELETE FROM issue_photos");
    await connection.execute("DELETE FROM added_details");
    await connection.execute("DELETE FROM info_requests");
    await connection.execute("DELETE FROM feedback_answers");
    await connection.execute("DELETE FROM feedback");
    await connection.execute("DELETE FROM progress_updates");
    await connection.execute(
      "UPDATE repair_submissions SET decided_visit_id = NULL",
    );
    await connection.execute("DELETE FROM site_inspections");
    await connection.execute("DELETE FROM site_checks");
    await connection.execute("DELETE FROM repair_causes");
    await connection.execute("DELETE FROM issue_recordings");
    await connection.execute("DELETE FROM reinspections");
    await connection.execute("DELETE FROM disputes");
    await connection.execute("DELETE FROM repair_submissions");
    await connection.execute("DELETE FROM deadline_events");
    await connection.execute("DELETE FROM assignments");
    await connection.execute("DELETE FROM issues");
    await connection.execute("DELETE FROM refresh_tokens");
    await connection.execute("UPDATE users SET created_by = NULL");
    await connection.execute("DELETE FROM users");
    await connection.execute("DELETE FROM contractors");
  });
}
