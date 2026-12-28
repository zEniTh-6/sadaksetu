import { loadConfig } from "../src/config";
import { testDbConfig } from "./testDatabase";

const env = {
  NODE_ENV: "development",
  PORT: "3000",
  DB_HOST: "localhost",
  DB_PORT: "1521",
  DB_SERVICE: "XEPDB1",
  DB_USER: "SADAKSETU",
  DB_PASSWORD: "app-password",
  DB_TEST_USER: "SADAKSETU_TEST",
  DB_TEST_PASSWORD: "test-password",
} as const;

test("reads the settings from the environment", () => {
  expect(loadConfig(env)).toEqual({
    isProduction: false,
    port: 3000,
    db: {
      user: "SADAKSETU",
      password: "app-password",
      connectString: "localhost:1521/XEPDB1",
    },
  });
});

test("names every missing variable", () => {
  const incomplete = { ...env, DB_HOST: undefined, DB_PASSWORD: "" };

  expect(() => loadConfig(incomplete)).toThrow(/DB_HOST[^]*DB_PASSWORD/);
});

test.each(["abc", "0", "70000"])("rejects %s as a port", (PORT) => {
  expect(() => loadConfig({ ...env, PORT })).toThrow(/PORT/);
});

test("does not repeat a password in the error", () => {
  expect(() => loadConfig({ ...env, PORT: "abc" })).toThrow(
    expect.objectContaining({
      message: expect.not.stringContaining("app-password"),
    }),
  );
});

test("tests connect as the test user", () => {
  expect(testDbConfig(env)).toMatchObject({
    user: "SADAKSETU_TEST",
    password: "test-password",
  });
});

test("tests refuse to run as the app user", () => {
  expect(() => testDbConfig({ ...env, DB_TEST_USER: "sadaksetu" })).toThrow(
    /different user/,
  );
});
