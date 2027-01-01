import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { createAccount } from "../src/auth/accounts";
import { insertJob, claimJob, type Job } from "../src/db/jobs";
import { closePool, query, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import type { ReportForm } from "../src/issues/reportForm";
import { submitReport } from "../src/issues/reports";
import { reportChecks } from "../src/jobs/reportChecks";
import {
  retryDelayMinutes,
  runJobs,
  runNextJob,
  type JobHandlers,
} from "../src/jobs/runJobs";
import { citizen } from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";

const SANGLI = { lat: 16.8524, lng: 74.5815 };
const NORTH_800_M = {
  device_lat: SANGLI.lat + 800 / 111_195,
  device_lng: SANGLI.lng,
};

const config = loadTestConfig();
const checks = reportChecks(config.locationCheck);

let asha: User;
let sunil: User;
let log: jest.SpyInstance;
let errorLog: jest.SpyInstance;

beforeAll(openTestDatabase);
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  log = jest.spyOn(console, "log").mockImplementation();
  errorLog = jest.spyOn(console, "error").mockImplementation();
  asha = await createAccount(citizen, "SYSTEM");
  sunil = await createAccount(
    { ...citizen, fullName: "Sunil More", phone: "9876543220" },
    "SYSTEM",
  );
});

afterEach(() => jest.restoreAllMocks());

function createPhoto(red: number): Promise<Buffer> {
  return sharp({
    create: {
      width: 40,
      height: 30,
      channels: 3,
      background: { r: red, g: 90, b: 90 },
    },
  })
    .png()
    .toBuffer();
}

async function reportIssue(
  reporter: User,
  changes: Partial<ReportForm> = {},
  photo?: Buffer,
): Promise<number> {
  const { issueId } = await submitReport(
    reporter,
    {
      description: "Deep pothole near the bus stand",
      ...SANGLI,
      client_request_id: randomUUID(),
      ...changes,
    },
    photo ?? (await createPhoto(200)),
    new Date(),
    config.reports,
  );
  return issueId;
}

async function runAll(handlers: JobHandlers = checks) {
  while (await runNextJob(handlers));
}

async function flagsOf(issueId: number) {
  const rows = await query<{ FLAG_TYPE: string }>(
    `SELECT flag_type FROM issue_flags
     WHERE issue_id = :id AND flag_type <> 'VALIDATION_PENDING' ORDER BY id`,
    { id: issueId },
  );
  return rows.map((row) => row.FLAG_TYPE);
}

async function statusOf(issueId: number) {
  const [row] = await query<{ STATUS: string }>(
    "SELECT status FROM issues WHERE id = :id AND closure_type IS NULL",
    { id: issueId },
  );
  return row?.STATUS;
}

function jobRows() {
  return query<{
    JOB_TYPE: string;
    STATE: string;
    ATTEMPTS: number;
    LAST_ERROR: string | null;
    WAIT_MINUTES: number;
  }>(
    `SELECT job_type, state, attempts, last_error,
            ROUND((CAST(run_at AS DATE) - CAST(SYSTIMESTAMP AT TIME ZONE 'UTC' AS DATE))
                  * 24 * 60) AS wait_minutes
     FROM jobs ORDER BY id`,
  );
}

async function change(sql: string) {
  await withTransaction((connection) => connection.execute(sql));
}

async function addJobs(count: number, maxAttempts = 3) {
  await withTransaction(async (connection) => {
    for (let i = 1; i <= count; i++) {
      await insertJob(connection, "AI_CHECK", i, maxAttempts);
    }
  });
}

describe("LOCATION_CHECK", () => {
  test("a matching location raises nothing", async () => {
    const id = await reportIssue(asha, {
      device_lat: SANGLI.lat,
      device_lng: SANGLI.lng,
      device_accuracy_m: 12,
    });

    await runAll();

    expect(await flagsOf(id)).toEqual([]);
  });

  test("no device location raises nothing", async () => {
    const id = await reportIssue(asha);

    await runAll();

    expect(await flagsOf(id)).toEqual([]);
  });

  test("800 m apart with 500 m accuracy is only a mismatch", async () => {
    const id = await reportIssue(asha, {
      ...NORTH_800_M,
      device_accuracy_m: 500,
    });

    await runAll();

    expect(await flagsOf(id)).toEqual(["LOCATION_MISMATCH"]);
  });

  test("800 m apart with 10 m accuracy is also suspicious", async () => {
    const id = await reportIssue(asha, {
      ...NORTH_800_M,
      device_accuracy_m: 10,
    });

    await runAll();

    expect(await flagsOf(id)).toEqual(["LOCATION_MISMATCH", "SUSPICIOUS"]);
    expect(await statusOf(id)).toBe("REPORTED");
    expect(
      await query(
        `SELECT actor_id, actor_role, new_value, reason FROM audit_log
         WHERE issue_id = :id AND new_value = 'LOCATION_MISMATCH'`,
        { id },
      ),
    ).toEqual([
      {
        ACTOR_ID: null,
        ACTOR_ROLE: "SYSTEM",
        NEW_VALUE: "LOCATION_MISMATCH",
        REASON: "The phone was 800 m from the chosen place (accuracy 10 m)",
      },
    ]);
  });
});

describe("PHOTO_HASH_CHECK", () => {
  test("flags the later report with the same photo, from any account", async () => {
    const photo = await createPhoto(10);
    const first = await reportIssue(asha, {}, photo);
    const other = await reportIssue(asha, {}, await createPhoto(11));
    const copy = await reportIssue(sunil, {}, photo);

    await runAll();

    expect(await flagsOf(first)).toEqual([]);
    expect(await flagsOf(other)).toEqual([]);
    expect(
      await query(
        `SELECT issue_id, related_issue_id, reason FROM issue_flags
         WHERE flag_type = 'PHOTO_REUSED'`,
      ),
    ).toEqual([
      {
        ISSUE_ID: copy,
        RELATED_ISSUE_ID: first,
        REASON: `Exactly the same photo as in issue ${first}`,
      },
    ]);
    expect(await query("SELECT id FROM issue_photos")).toHaveLength(3);
    for (const id of [first, other, copy]) {
      expect(await statusOf(id)).toBe("REPORTED");
    }
  });
});

describe("AI_CHECK", () => {
  const pending = () =>
    query<{ CLEARED: number }>(
      `SELECT CASE WHEN cleared_at IS NULL THEN 0 ELSE 1 END AS cleared
       FROM issue_flags WHERE flag_type = 'VALIDATION_PENDING'`,
    );

  test("leaves the report marked as not checked yet", async () => {
    await reportIssue(asha);

    await runAll();

    expect(await pending()).toEqual([{ CLEARED: 0 }]);
  });

  test("does not raise the flag again after an officer cleared it", async () => {
    await reportIssue(asha);
    await change("UPDATE issue_flags SET cleared_at = SYSTIMESTAMP");

    await runAll();

    expect(await pending()).toEqual([{ CLEARED: 1 }]);
  });
});

describe("running jobs", () => {
  test("finishes the checks and leaves jobs without a handler", async () => {
    await reportIssue(asha);

    await runAll();

    const states = (await jobRows()).map((job) => [job.JOB_TYPE, job.STATE]);
    expect(states).toEqual([
      ["LOCATION_CHECK", "DONE"],
      ["PHOTO_HASH_CHECK", "DONE"],
      ["AI_CHECK", "DONE"],
      ["FIND_RELATED", "QUEUED"],
    ]);
  });

  test("logs the outcome without personal data", async () => {
    await reportIssue(asha, { ...NORTH_800_M, device_accuracy_m: 10 });

    await runAll();

    const lines = log.mock.calls.map(([line]) => line as string);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(
      /^job \d+ LOCATION_CHECK, attempt 1 of 3: DONE, raised LOCATION_MISMATCH, SUSPICIOUS$/,
    );
    expect(lines.join()).not.toMatch(/16\.8|74\.5|9876543210|Asha|pothole/);
  });

  test("retries a failing job, then marks it FAILED", async () => {
    const id = await reportIssue(asha);
    const failing: JobHandlers = {
      LOCATION_CHECK: async (connection) => {
        await connection.execute(
          "UPDATE issues SET description = 'changed' WHERE id = :id",
          { id },
        );
        throw new Error("Asha Patil 9876543210");
      },
    };

    await runAll(failing);
    let [job] = await jobRows();
    expect(job).toMatchObject({ STATE: "QUEUED", ATTEMPTS: 1 });
    expect(job.WAIT_MINUTES).toBe(1);

    await change("UPDATE jobs SET run_at = SYSTIMESTAMP");
    await runAll(failing);
    [job] = await jobRows();
    expect(job).toMatchObject({ STATE: "QUEUED", ATTEMPTS: 2 });
    expect(job.WAIT_MINUTES).toBe(2);

    await change("UPDATE jobs SET run_at = SYSTIMESTAMP");
    await runAll(failing);
    [job] = await jobRows();
    expect(job).toMatchObject({ STATE: "FAILED", ATTEMPTS: 3 });
    expect(await runNextJob(failing)).toBe(false);

    expect(await statusOf(id)).toBe("REPORTED");
    expect(
      await query("SELECT id FROM issues WHERE description = 'changed'"),
    ).toEqual([]);
    const written = `${job.LAST_ERROR} ${errorLog.mock.calls.join()}`;
    expect(written).toMatch(/Error/);
    expect(written).not.toMatch(/Asha|9876543210/);
  });

  test("a failing job does not hold up the others", async () => {
    await reportIssue(asha);

    await runAll({
      ...checks,
      LOCATION_CHECK: () => Promise.reject(new Error("failed")),
    });

    const states = (await jobRows()).map((job) => job.STATE);
    expect(states).toEqual(["QUEUED", "DONE", "DONE", "QUEUED"]);
  });

  test("waits longer after each failure, up to 6 hours", () => {
    expect([1, 2, 3, 4, 9, 10, 50].map(retryDelayMinutes)).toEqual([
      1, 2, 4, 8, 256, 360, 360,
    ]);
  });
});

describe("several workers", () => {
  test("a job being taken by one worker is skipped by the next", async () => {
    await addJobs(2);

    const [first, second, third] = await withTransaction(async (a) => {
      const one = await claimJob(a, ["AI_CHECK"]);
      return withTransaction(async (b) => {
        const two = await claimJob(b, ["AI_CHECK"]);
        return [
          one,
          two,
          await withTransaction((c) => claimJob(c, ["AI_CHECK"])),
        ];
      });
    });

    expect(first).toMatchObject({ entityId: 1, attempt: 1 });
    expect(second).toMatchObject({ entityId: 2, attempt: 1 });
    expect(third).toBeUndefined();
  });

  test("two loops never process the same job", async () => {
    const jobCount = 60;
    await addJobs(jobCount);
    const processed: string[] = [];
    const stop = new AbortController();
    const loop = (worker: string) =>
      runJobs(
        {
          AI_CHECK: async (_connection, entityId) => {
            processed.push(`${worker}${entityId}`);
            if (processed.length >= jobCount) {
              stop.abort();
            }
            return "ok";
          },
        },
        async () => undefined,
        stop.signal,
        10,
      );

    await Promise.all([loop("a"), loop("b")]);

    const ids = processed.map((entry) => Number(entry.slice(1)));
    expect(ids.sort((a, b) => a - b)).toEqual(
      Array.from({ length: jobCount }, (_value, index) => index + 1),
    );
    expect(processed.some((entry) => entry.startsWith("a"))).toBe(true);
    expect(processed.some((entry) => entry.startsWith("b"))).toBe(true);
    const jobs = await jobRows();
    expect(
      jobs.every((job) => job.STATE === "DONE" && job.ATTEMPTS === 1),
    ).toBe(true);
  });

  const claim = () =>
    withTransaction((connection) => claimJob(connection, ["AI_CHECK"]));
  const expire = () =>
    change("UPDATE jobs SET locked_until = SYSTIMESTAMP - INTERVAL '1' MINUTE");

  test("a job of a crashed worker is taken again, then FAILED", async () => {
    await addJobs(1, 2);

    expect(await claim()).toMatchObject({ attempt: 1 });
    expect(await claim()).toBeUndefined();
    await expire();
    expect(await claim()).toMatchObject({ attempt: 2 });
    await expire();

    expect(await runNextJob(checks)).toBe(false);
    expect(await jobRows()).toMatchObject([
      { STATE: "FAILED", ATTEMPTS: 2, LAST_ERROR: "WORKER_STOPPED" },
    ]);
  });

  test("a worker that lost its job saves nothing", async () => {
    const id = await reportIssue(asha);
    let takenOver: Job | undefined;

    await runNextJob({
      LOCATION_CHECK: async (connection) => {
        await change(
          `UPDATE jobs SET locked_until = SYSTIMESTAMP - INTERVAL '1' MINUTE
           WHERE state = 'RUNNING'`,
        );
        takenOver = await withTransaction((other) =>
          claimJob(other, ["LOCATION_CHECK"]),
        );
        await connection.execute(
          "UPDATE issues SET description = 'changed' WHERE id = :id",
          { id },
        );
        return "too late";
      },
    });

    expect(takenOver).toMatchObject({ attempt: 2 });
    expect((await jobRows())[0]).toMatchObject({
      STATE: "RUNNING",
      ATTEMPTS: 2,
    });
    expect(
      await query("SELECT id FROM issues WHERE description = 'changed'"),
    ).toEqual([]);
  });

  test("the loop goes on after a database error and stops when asked", async () => {
    await addJobs(1);
    const stop = new AbortController();
    let calls = 0;
    const handlers: JobHandlers = {
      AI_CHECK: async () => {
        stop.abort();
        return "ok";
      },
    };
    const broken = new Proxy(handlers, {
      ownKeys(target) {
        calls++;
        if (calls === 1) {
          throw new Error("connection lost");
        }
        return Reflect.ownKeys(target);
      },
    });

    await runJobs(broken, async () => undefined, stop.signal, 10);

    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(await jobRows()).toMatchObject([{ STATE: "DONE" }]);
  });
});
