import { loadConfig } from "../src/config";
import { testConfig } from "./testDatabase";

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
  JWT_SECRET: "0123456789abcdef0123456789abcdef",
} as const;

test("reads the settings from the environment", () => {
  expect(loadConfig(env)).toEqual({
    isProduction: false,
    port: 3000,
    trustProxyHops: 0,
    auth: {
      jwtSecret: "0123456789abcdef0123456789abcdef",
      accessTokenMinutes: 15,
      refreshTokenDays: 30,
    },
    reports: {
      maxPhotoBytes: 5 * 1024 * 1024,
      reportsPerHour: 10,
      duplicateRadiusM: 50,
      boundaryMarginM: 500,
      jobMaxAttempts: 5,
      aiJobAttempts: 20,
      voice: {
        isOn: false,
        maxSeconds: 60,
        waitMs: 10_000,
        textsPerHour: 30,
      },
      duplicates: { textFrom: 0.6, photoBits: 10, minTextLength: 15 },
      recurrence: { radiusM: 50, windowDays: 90 },
      phoneTime: { clockLimitMinutes: 10, ageLimitHours: 72 },
      detailWindowDays: 14,
    },
    ai: null,
    feed: { fixedRecentlyDays: 30 },
    route: { maxAgeMinutes: 10, maxErrorM: 500 },
    trackRecord: { months: 12, minCases: 5 },
    locationCheck: {
      mismatchM: 100,
      accuracyFactor: 1.5,
      goodAccuracyM: 50,
    },
    priority: {
      names: { HIGH: "High", NORMAL: "Normal", LOW: "Low" },
      highFrom: 50,
      normalFrom: 20,
      maxPoints: {
        aiRisk: 50,
        supporters: 25,
        timeSpread: 15,
        sensitivePlace: 30,
        recurring: 20,
      },
      fullSupporters: 20,
      fullSpreadDays: 7,
      newAccountDays: 7,
      newAccountLimit: 5,
      sensitiveRadiusM: 150,
      sensitiveMinimum: null,
    },
    deadlines: {
      workingDays: { HIGH: 2, NORMAL: 7, LOW: 15 },
      weeklyDaysOff: ["SUNDAY"],
    },
    contractor: { progressCheckHour: 20, maxRepairPhotos: 5 },
    alerts: {
      checkMinutes: 15,
      visitLimitDays: 2,
      decisionLimitDays: 2,
      disputeLimitDays: 2,
      reinspectionLimitDays: 2,
      siteCheckLimitDays: 2,
      reminderRepeatDays: 1,
    },
    verification: {
      maxSitePhotos: 5,
      assignerMayVerify: true,
      feedbackWindowDays: 14,
    },
    supervision: { adminMayChangeJobs: false },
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

test("rejects settings with which support alone suggests HIGH", () => {
  expect(() =>
    loadConfig({ ...env, PRIORITY_POINTS_SUPPORTERS: "35" }),
  ).toThrow(/PRIORITY_POINTS_SUPPORTERS/);
  expect(() => loadConfig({ ...env, PRIORITY_NORMAL_FROM: "50" })).toThrow(
    /PRIORITY_NORMAL_FROM/,
  );
});

test("reads a minimum priority for sensitive places", () => {
  const minimum = (SENSITIVE_MIN_PRIORITY: string) =>
    loadConfig({ ...env, SENSITIVE_MIN_PRIORITY }).priority.sensitiveMinimum;

  expect(minimum("HIGH")).toBe("HIGH");
  expect(minimum("")).toBeNull();
  expect(() => minimum("URGENT")).toThrow(/SENSITIVE_MIN_PRIORITY/);
});

test("reads the days of the week without work", () => {
  const daysOff = (WEEKLY_DAYS_OFF: string) =>
    loadConfig({ ...env, WEEKLY_DAYS_OFF }).deadlines.weeklyDaysOff;

  expect(daysOff("SATURDAY, SUNDAY")).toEqual(["SATURDAY", "SUNDAY"]);
  expect(daysOff("")).toEqual([]);
  expect(() => daysOff("Sun")).toThrow(/WEEKLY_DAYS_OFF/);
});

test("rejects a short JWT secret", () => {
  expect(() => loadConfig({ ...env, JWT_SECRET: "short" })).toThrow(
    /JWT_SECRET/,
  );
});

test("does not repeat a password in the error", () => {
  expect(() => loadConfig({ ...env, PORT: "abc" })).toThrow(
    expect.objectContaining({
      message: expect.not.stringContaining("app-password"),
    }),
  );
});

test("tests connect as the test user", () => {
  expect(testConfig(env).db).toMatchObject({
    user: "SADAKSETU_TEST",
    password: "test-password",
  });
});

test("tests refuse to run as the app user", () => {
  expect(() => testConfig({ ...env, DB_TEST_USER: "sadaksetu" })).toThrow(
    /different user/,
  );
});

test("the AI service needs a long key", () => {
  const url = { ...env, AI_URL: "http://127.0.0.1:8001" };
  expect(() => loadConfig(url)).toThrow(/AI_KEY/);
  expect(() => loadConfig({ ...env, AI_URL: "file:///ai" })).toThrow(/AI_URL/);
  const key = "k".repeat(32);
  expect(loadConfig({ ...url, AI_KEY: key }).ai).toEqual({
    url: "http://127.0.0.1:8001",
    key,
    timeoutMs: 30_000,
  });
});
