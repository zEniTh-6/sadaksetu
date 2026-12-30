import path from "node:path";
import { loadConfig, readEnv, type Config } from "../src/config";
import { runMigrations } from "../src/db/migrations";
import { openPool, withTransaction } from "../src/db/pool";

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
    BOUNDARY_MARGIN_M: "500",
    JOB_MAX_ATTEMPTS: "3",
    LOCATION_MISMATCH_M: "100",
    LOCATION_ACCURACY_FACTOR: "1.5",
    GOOD_ACCURACY_M: "50",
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
    await connection.execute("DELETE FROM issue_links");
    await connection.execute("DELETE FROM info_requests");
    await connection.execute("DELETE FROM issue_supports");
    await connection.execute("DELETE FROM issue_status_history");
    await connection.execute("DELETE FROM issue_flags");
    await connection.execute("DELETE FROM issue_photos");
    await connection.execute("DELETE FROM issues");
    await connection.execute("DELETE FROM refresh_tokens");
    await connection.execute("UPDATE users SET created_by = NULL");
    await connection.execute("DELETE FROM users");
    await connection.execute("DELETE FROM contractors");
  });
}
