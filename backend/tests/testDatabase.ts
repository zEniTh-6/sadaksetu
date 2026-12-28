import { loadConfig, readEnv, type DbConfig } from "../src/config";

export function testDbConfig(env: NodeJS.ProcessEnv): DbConfig {
  const { DB_USER, DB_TEST_USER, DB_TEST_PASSWORD } = env;
  if (!DB_TEST_USER || !DB_TEST_PASSWORD) {
    throw new Error("Set DB_TEST_USER and DB_TEST_PASSWORD to run the tests");
  }
  if (DB_TEST_USER.toUpperCase() === DB_USER?.toUpperCase()) {
    throw new Error("DB_TEST_USER must be a different user from DB_USER");
  }
  return loadConfig({
    ...env,
    DB_USER: DB_TEST_USER,
    DB_PASSWORD: DB_TEST_PASSWORD,
  }).db;
}

export function loadTestDbConfig(): DbConfig {
  return testDbConfig(readEnv());
}
