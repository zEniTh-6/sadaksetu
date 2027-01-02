import { randomUUID } from "node:crypto";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import {
  AiRefused,
  AiUnavailable,
  type AiClient,
  type Fingerprint,
  type PhotoRisk,
  type PhotoVerdict,
} from "../src/ai/AiClient";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import { requeueFailedChecks } from "../src/db/aiResults";
import { closePool, query, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { aiChecks } from "../src/jobs/aiChecks";
import { recurrenceCheck } from "../src/jobs/recurrence";
import { reportChecks } from "../src/jobs/reportChecks";
import { runJobs, runNextJob, type JobHandlers } from "../src/jobs/runJobs";
import { admin, citizen, createAndLogin, officer, PASSWORD } from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";
import { findingOf } from "./visits";

jest.setTimeout(30_000);

const METRES_PER_DEGREE = 111_195;
const SANGLI = { lat: 16.8524, lng: 74.5815 };
const model = { name: "a-model", version: "7" };
const config = loadTestConfig();

const POTHOLE: PhotoVerdict = {
  verdict: "VALID",
  reason: "POTHOLE",
  confidence: 0.8,
  model,
};
const ROAD: PhotoVerdict = {
  verdict: "UNCERTAIN",
  reason: "UNSURE",
  confidence: 0,
  model,
};
const SELFIE: PhotoVerdict = {
  verdict: "INVALID",
  reason: "PERSON",
  confidence: 0.99,
  model,
};

interface Account {
  user: User;
  accessToken: string;
}

let app: Express;
let asha: Account;
let sunil: Account;
let patil: Account;
let kale: Account;
let boss: Account;
let krishna: Account;
let log: jest.SpyInstance;
let errorLog: jest.SpyInstance;
let client: jest.Mocked<AiClient>;
let shade = 0;

beforeAll(openTestDatabase);
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(config);
  asha = await createAndLogin(app, citizen);
  sunil = await createAndLogin(app, { ...citizen, phone: "9876543220" });
  patil = await createAndLogin(app, officer);
  kale = await createAndLogin(app, { ...officer, phone: "9876543240" });
  boss = await createAndLogin(app, admin);
  krishna = await createAndLogin(app, {
    role: "CONTRACTOR",
    fullName: "Nitin Jadhav",
    phone: "9876543230",
    password: PASSWORD,
    companyName: "Krishna Roadworks",
  });
  log = jest.spyOn(console, "log").mockImplementation();
  errorLog = jest.spyOn(console, "error").mockImplementation();
  let hash = 0;
  client = {
    validatePhoto: jest.fn<Promise<PhotoVerdict>, [Buffer]>(
      async () => POTHOLE,
    ),
    rateRisk: jest.fn<Promise<PhotoRisk>, [Buffer]>(async () => ({
      result: {
        risk: 0.9,
        level: "HIGH" as const,
        count: 2,
        size: 0.2,
        confidence: 0.9,
      },
      model,
    })),
    // Far apart, unless a test says otherwise.
    fingerprint: jest.fn<Promise<Fingerprint>, [Buffer]>(async () => ({
      fingerprint: "0f35"[hash++ % 4].repeat(16),
      model,
    })),
    writeOut: jest.fn(),
    compareTexts: jest.fn(async (_text, others: string[]) => ({
      similarities: others.map(() => 0.9),
      model,
    })),
  };
});
afterEach(() => jest.restoreAllMocks());

const get = (path: string, { accessToken }: Account) =>
  request(app).get(path).auth(accessToken, { type: "bearer" });
const post = (path: string, { accessToken }: Account) =>
  request(app).post(path).auth(accessToken, { type: "bearer" });

// Each photo is another one, so that nothing looks reused.
function takePhoto(): Promise<Buffer> {
  shade = (shade + 1) % 250;
  return sharp({
    create: {
      width: 40,
      height: 30,
      channels: 3,
      background: { r: shade, g: 90, b: 90 },
    },
  })
    .jpeg()
    .toBuffer();
}

async function report(
  by = asha,
  fields: Record<string, string | number> = {},
): Promise<number> {
  const response = await post("/issues", by)
    .field({
      description: "Deep pothole near the bus stand",
      ...SANGLI,
      client_request_id: randomUUID(),
      ...fields,
    })
    .attach("photo", await takePhoto(), "photo.jpg");
  expect(response.status).toBe(201);
  return response.body.issue.id;
}

const north = (metres: number) => ({
  lat: SANGLI.lat + metres / METRES_PER_DEGREE,
});

const checks = () => aiChecks(client, config.reports);

async function runAll(handlers: JobHandlers = checks()) {
  while (await runNextJob(handlers));
}

// Runs the jobs again and again, without the waiting times.
async function runUntilFailed(handlers = checks()) {
  for (let attempt = 0; attempt < config.reports.aiJobAttempts; attempt++) {
    await change(
      "UPDATE jobs SET run_at = SYSTIMESTAMP WHERE state = 'QUEUED'",
    );
    await runAll(handlers);
  }
}

const change = (sql: string, binds: Record<string, string | number> = {}) =>
  withTransaction((connection) => connection.execute(sql, binds));

const review = async (issueId: number, by = patil) =>
  (await get(`/officer/issues/${issueId}`, by)).body.issue;

const openFlags = async (issueId: number): Promise<string[]> =>
  (await review(issueId)).flags.map(({ type }: { type: string }) => type);

const ownReport = async (issueId: number, by = asha) =>
  (await get(`/issues/${issueId}`, by)).body.issue;

const messages = async (to: Account) =>
  (await get("/me/notifications", to)).body.notifications.map(
    (sent: { eventType: string; message: string | null }) => [
      sent.eventType,
      sent.message,
    ],
  );

const unavailable = () => Promise.reject(new AiUnavailable("AI_TIMEOUT"));

const count = async (sql: string) => (await query(sql)).length;

const actions = async (issueId: number) =>
  (
    await query<{ ACTION: string }>(
      "SELECT action FROM audit_log WHERE issue_id = :id ORDER BY id",
      { id: issueId },
    )
  ).map((row) => row.ACTION);

describe("checking the photo of a report", () => {
  test("a timeout keeps the report with a pending check", async () => {
    client.validatePhoto.mockImplementation(unavailable);
    const id = await report();

    await runAll();

    expect(await ownReport(id)).toMatchObject({
      status: "REPORTED",
      isPhotoBeingChecked: true,
    });
    expect(await openFlags(id)).toEqual(["VALIDATION_PENDING"]);
    expect((await review(id)).aiCheck).toEqual({ state: "PENDING" });
    expect(
      await query(
        "SELECT state, attempts, last_error FROM jobs WHERE job_type = 'AI_CHECK'",
      ),
    ).toMatchObject([{ STATE: "QUEUED", ATTEMPTS: 1 }]);

    client.validatePhoto.mockResolvedValue(POTHOLE);
    await runUntilFailed();
    expect(await openFlags(id)).toEqual([]);
    expect((await review(id)).aiCheck.state).toBe("DONE");
  });

  test("a pothole stores the results and clears the flag", async () => {
    const id = await report();

    await runAll();

    const { aiCheck, flags } = await review(id);
    expect(flags).toEqual([]);
    expect(aiCheck).toMatchObject({
      state: "DONE",
      verdict: "VALID",
      confidence: 0.8,
      model,
      confirmedAt: null,
      risk: { risk: 0.9, level: "HIGH", count: 2, size: 0.2 },
    });
    expect(
      await query(
        `SELECT check_type, model_name, model_version FROM ai_results
         ORDER BY check_type`,
      ),
    ).toEqual(
      ["FINGERPRINT", "PHOTO", "RISK"].map((type) => ({
        CHECK_TYPE: type,
        MODEL_NAME: "a-model",
        MODEL_VERSION: "7",
      })),
    );
    expect(await messages(asha)).toEqual([]);
  });

  test("only a small copy without the hidden data is sent", async () => {
    const original = await sharp({
      create: { width: 2000, height: 1500, channels: 3, background: "gray" },
    })
      .withExif({ IFD0: { Model: "Secret phone" } })
      .jpeg()
      .toBuffer();
    const id = await report();
    await withTransaction((connection) =>
      connection.execute(
        "UPDATE issue_photos SET content = :content WHERE issue_id = :id",
        { id, content: original },
      ),
    );

    await runAll();

    const [sent] = client.validatePhoto.mock.calls[0];
    const { width, height, exif } = await sharp(sent).metadata();
    expect([width, height, exif]).toEqual([1024, 768, undefined]);
  });

  test("a selfie is flagged and the citizen is asked", async () => {
    client.validatePhoto.mockResolvedValue(SELFIE);
    const id = await report();

    await runAll();

    expect(await openFlags(id)).toEqual(["AI_INVALID"]);
    expect(await messages(asha)).toEqual([
      ["PHOTO_DOUBTED", "The photo looks like a person"],
    ]);
    expect(await ownReport(id)).toMatchObject({
      status: "REPORTED",
      closure: null,
      isPhotoBeingChecked: false,
      photoDoubt: { reason: "PERSON", isConfirmed: false },
    });
    expect(await ownReport(id)).not.toHaveProperty("aiCheck");
    const { issues } = (await get("/officer/queue", patil)).body;
    expect(issues).toMatchObject([{ id, flags: [{ type: "AI_INVALID" }] }]);
    expect(
      await query(
        "SELECT raised_source FROM issue_flags WHERE flag_type = 'AI_INVALID'",
      ),
    ).toEqual([{ RAISED_SOURCE: "AI" }]);
  });

  test("a road without a pothole is uncertain and never rejected", async () => {
    client.validatePhoto.mockResolvedValue(ROAD);
    const id = await report();

    await runAll();

    expect(await openFlags(id)).toEqual(["AI_UNCERTAIN"]);
    expect(await review(id)).toMatchObject({
      status: "REPORTED",
      closure: null,
      aiCheck: { verdict: "UNCERTAIN", risk: null },
    });
    expect(client.rateRisk).not.toHaveBeenCalled();
    expect(await ownReport(id)).toMatchObject({
      isPhotoBeingChecked: false,
      photoDoubt: null,
    });
    expect(await messages(asha)).toEqual([]);
  });

  test.each(["rejected", "linked", "resolved"])(
    "a late result for a %s issue is only stored",
    async (how) => {
      client.validatePhoto.mockResolvedValue(SELFIE);
      const main = await report(sunil);
      const id = await report();
      if (how === "rejected") {
        const closed = await post(`/officer/issues/${id}/reject`, patil).send({
          reason: "UNCLEAR_PHOTO",
        });
        expect(closed.status).toBe(200);
      } else if (how === "linked") {
        await post(`/officer/issues/${main}/accept`, patil);
        const linked = await post(
          `/officer/issues/${id}/link-duplicate`,
          patil,
        ).send({ mainIssueId: main, reason: "The same pothole" });
        expect(linked.status).toBe(200);
      } else {
        await change("UPDATE issues SET status = 'RESOLVED' WHERE id = :id", {
          id,
        });
      }
      const before = await messages(asha);

      await runAll();

      expect(await openFlags(id)).toEqual([]);
      expect(await messages(asha)).toEqual(before);
      expect((await review(id)).aiCheck).toMatchObject({
        state: "DONE",
        verdict: "INVALID",
      });
    },
  );

  test("an accepted report gets the flag, but no question", async () => {
    client.validatePhoto.mockResolvedValue(SELFIE);
    const id = await report();
    await post(`/officer/issues/${id}/accept`, patil);

    await runAll();

    expect(await openFlags(id)).toEqual(["AI_INVALID"]);
    expect(await messages(asha)).toEqual([["ISSUE_ACCEPTED", null]]);
    expect(await ownReport(id)).toMatchObject({ photoDoubt: null });
  });

  test("the log has no personal data", async () => {
    client.validatePhoto.mockResolvedValue(SELFIE);
    await report();

    await runAll();

    const lines = [...log.mock.calls, ...errorLog.mock.calls].join("\n");
    expect(lines).toMatch(/AI_CHECK, attempt 1 of 3: DONE, INVALID/);
    expect(lines).not.toMatch(/Asha|98765|16\.85|bus stand/);
  });
});

describe("after the last failed try", () => {
  test("the check shows as failed and Admins hear it once per outage", async () => {
    client.validatePhoto.mockImplementation(unavailable);
    const first = await report();
    const second = await report(sunil, north(500));

    await runUntilFailed();

    for (const id of [first, second]) {
      expect(await openFlags(id)).toEqual(["VALIDATION_PENDING"]);
      expect((await review(id)).aiCheck).toEqual({ state: "FAILED" });
    }
    expect((await ownReport(first)).isPhotoBeingChecked).toBe(false);
    expect(await messages(boss)).toEqual([["AI_UNAVAILABLE", null]]);
    expect(await messages(patil)).toEqual([]);

    // The service works again, and then it stops once more.
    client.validatePhoto.mockResolvedValue(POTHOLE);
    expect(await withTransaction(requeueFailedChecks)).toBe(2);
    await runAll();
    expect(await openFlags(first)).toEqual([]);
    expect((await review(second)).aiCheck.state).toBe("DONE");

    client.validatePhoto.mockImplementation(unavailable);
    await report(asha, north(1000));
    await runUntilFailed();
    expect(await messages(boss)).toHaveLength(2);
  });

  test("one photo that cannot be checked is not an outage", async () => {
    client.validatePhoto.mockRejectedValue(new AiRefused("AI_STATUS_422"));
    const id = await report();

    await runUntilFailed();

    expect((await review(id)).aiCheck).toEqual({ state: "FAILED" });
    expect(await messages(boss)).toEqual([]);
  });

  test("a waiting AI service does not hold up the other jobs", async () => {
    const stop = new AbortController();
    let release = () => {};
    client.validatePhoto.mockImplementation(
      () => new Promise((done) => (release = () => done(POTHOLE))),
    );
    await report();
    const noSchedule = async () => undefined;
    const aiLoop = runJobs(checks(), noSchedule, stop.signal, 10);
    const mainLoop = runJobs(
      reportChecks(config.locationCheck),
      noSchedule,
      stop.signal,
      10,
    );

    const isDone = () =>
      count(
        `SELECT id FROM jobs WHERE state = 'DONE'
           AND job_type IN ('LOCATION_CHECK', 'PHOTO_HASH_CHECK')`,
      );
    const started = Date.now();
    while ((await isDone()) < 2 && Date.now() - started < 10_000);
    expect(await isDone()).toBe(2);
    // No connection waits for the answer, so the report can still be changed.
    await change("UPDATE issues SET description = 'changed'");

    release();
    stop.abort();
    await Promise.all([aiLoop, mainLoop]);
  });
});

describe("when the photo is not a road", () => {
  let id: number;

  beforeEach(async () => {
    client.validatePhoto.mockResolvedValue(SELFIE);
    id = await report();
    await runAll();
  });

  const keep = (by = asha) => post(`/issues/${id}/keep-photo`, by);
  const retake = async (by = asha, fields: Record<string, string> = {}) =>
    post(`/issues/${id}/photo`, by)
      .field({ client_request_id: randomUUID(), ...fields })
      .attach("photo", await takePhoto(), "photo.jpg");

  test("Submit anyway keeps the report and the flag", async () => {
    const response = await keep();
    expect(response.status).toBe(200);
    expect(response.body.issue).toMatchObject({
      status: "REPORTED",
      photoDoubt: { isConfirmed: true },
    });
    expect((await keep()).status).toBe(200);

    expect(await openFlags(id)).toEqual(["AI_INVALID"]);
    expect((await review(id)).aiCheck.confirmedAt).toEqual(expect.any(String));
    expect(
      await query(
        "SELECT actor_role, reason FROM audit_log WHERE action = 'PHOTO_KEPT'",
      ),
    ).toEqual([
      { ACTOR_ROLE: "CITIZEN", REASON: "The citizen confirmed this report" },
    ]);
  });

  test("a new photo belongs to the same report", async () => {
    client.validatePhoto.mockResolvedValue(POTHOLE);
    const requestId = { client_request_id: randomUUID() };

    const sent = await retake(asha, requestId);
    const again = await retake(asha, requestId);

    expect([sent.status, again.status]).toEqual([201, 200]);
    expect(sent.body.issue).toMatchObject({
      id,
      isPhotoBeingChecked: true,
      photoDoubt: null,
    });
    expect(await count("SELECT id FROM issues")).toBe(1);
    expect(await query("SELECT kind FROM issue_photos ORDER BY id")).toEqual([
      { KIND: "REPLACED" },
      { KIND: "REPORT" },
    ]);
    expect(await openFlags(id)).toEqual(["VALIDATION_PENDING"]);
    expect((await review(id)).aiCheck).toEqual({ state: "PENDING" });

    await runAll({ ...checks(), ...reportChecks(config.locationCheck) });

    const after = await review(id);
    expect(after.flags).toEqual([]);
    expect(after.aiCheck.verdict).toBe("VALID");
    expect(after.earlierPhotos).toHaveLength(1);
    const old = await get(after.earlierPhotos[0].photoUrl, patil);
    expect([old.status, old.type]).toEqual([200, "image/jpeg"]);
    expect(await actions(id)).toEqual(
      expect.arrayContaining(["PHOTO_REPLACED", "FLAG_CLEARED"]),
    );
  });

  test("the old photo is for staff only", async () => {
    await retake();
    const { earlierPhotos } = await review(id);
    const [{ id: oldId, photoUrl }] = earlierPhotos;

    expect(await ownReport(id)).not.toHaveProperty("earlierPhotos");
    expect((await get(photoUrl, asha)).status).toBe(403);
    await change("UPDATE issue_photos SET is_public = 1 WHERE id = :id", {
      id: oldId,
    });
    await post(`/officer/issues/${id}/accept`, patil);
    const shared = `/feed/issues/${id}/photos/${oldId}`;
    expect((await get(shared, sunil)).status).toBe(404);
  });

  test("a second bad photo is asked about again", async () => {
    await retake();
    await runAll();

    expect(await openFlags(id)).toEqual(["AI_INVALID"]);
    expect(await messages(asha)).toHaveLength(2);
  });

  test("a result for the old photo changes nothing any more", async () => {
    await retake();
    let finish = () => {};
    client.validatePhoto.mockImplementationOnce(
      () => new Promise((done) => (finish = () => done(SELFIE))),
    );
    const running = runNextJob(checks());
    while (client.validatePhoto.mock.calls.length < 2) {
      await new Promise((done) => setTimeout(done, 5));
    }
    await change(
      "UPDATE issue_photos SET kind = 'REPLACED' WHERE issue_id = :id",
      { id },
    );
    finish();
    await running;

    expect(await messages(asha)).toHaveLength(1);
    expect(
      await count(
        "SELECT id FROM issue_flags WHERE flag_type = 'AI_INVALID' AND cleared_at IS NULL",
      ),
    ).toBe(0);
  });

  test("only the reporter may choose", async () => {
    expect((await keep(sunil)).status).toBe(404);
    expect((await retake(sunil)).status).toBe(404);
    expect((await keep(patil)).status).toBe(403);
    expect((await retake(krishna)).status).toBe(403);
    expect(await count("SELECT id FROM issue_photos")).toBe(1);
  });

  test("not after the review, and not without a doubt", async () => {
    const other = await report(asha, north(500));
    expect((await post(`/issues/${other}/keep-photo`, asha)).status).toBe(409);

    await post(`/officer/issues/${id}/accept`, patil);

    expect((await keep()).status).toBe(409);
    expect((await retake()).status).toBe(409);
    expect(await count("SELECT id FROM issue_photos")).toBe(2);
  });

  test("new photos count towards the reports per hour", async () => {
    for (let sent = 1; sent < config.reports.reportsPerHour; sent++) {
      expect((await retake()).status).toBe(201);
      await runAll();
    }
    const response = await retake();
    expect(response.status).toBe(429);
    expect(response.body.error.code).toBe("TOO_MANY_REPORTS");
  });

  test("a request id of something else is refused", async () => {
    const requestId = randomUUID();
    await report(asha, { ...north(500), client_request_id: requestId });
    const response = await retake(asha, { client_request_id: requestId });
    expect(response.status).toBe(409);
  });
});

describe("the priority", () => {
  const suggestion = async (id: number) =>
    (await get(`/officer/issues/${id}/priority`, patil)).body.issue;

  test("uses the risk of the photo", async () => {
    const id = await report();
    await post(`/officer/issues/${id}/accept`, patil);
    expect((await suggestion(id)).suggestion.isWithoutAiRisk).toBe(true);

    await runAll();

    const after = (await suggestion(id)).suggestion;
    expect(after.isWithoutAiRisk).toBe(false);
    expect(after.factors[0]).toEqual({
      type: "AI_RISK",
      value: 0.9,
      points: 45,
      maxPoints: 50,
    });
  });

  test("stays without AI risk when no pothole was found", async () => {
    client.validatePhoto.mockResolvedValue(ROAD);
    const id = await report();
    await post(`/officer/issues/${id}/accept`, patil);

    await runAll();

    expect((await suggestion(id)).suggestion.isWithoutAiRisk).toBe(true);
  });

  test("a late result never changes what the Officer chose", async () => {
    const id = await report();
    await post(`/officer/issues/${id}/accept`, patil);
    const before = (await suggestion(id)).suggestion.priority;
    const saved = await post(`/officer/issues/${id}/priority`, patil).send({
      priority: before,
      suggestedPriority: before,
    });
    expect(saved.status).toBe(200);

    await runAll();

    const after = await suggestion(id);
    expect(after.priority).toBe(before);
    expect(after.suggestion.priority).not.toBe(before);
    expect((await review(id)).aiCheck.risk.level).toBe("HIGH");
    expect(await count("SELECT id FROM priority_decisions")).toBe(1);
  });
});

describe("possible duplicates", () => {
  const ids = (issues: { id: number }[]) => issues.map(({ id }) => id);

  test("different descriptions on one road are not suggested", async () => {
    client.compareTexts.mockResolvedValue({ similarities: [0.35], model });
    const school = await report(asha, {
      description: "Small pothole in front of the school gate",
    });
    const market = await report(sunil, {
      description: "Road broken by the water pipe at the market",
      ...north(30),
    });

    await runAll();

    for (const [id, other] of [
      [market, school],
      [school, market],
    ]) {
      const { possibleDuplicates, otherNearby } = await review(id);
      expect(possibleDuplicates).toEqual([]);
      expect(otherNearby).toMatchObject([
        { id: other, distanceM: 30, textSimilarity: 0.35 },
      ]);
    }
    expect(
      await query("SELECT DISTINCT similarity, model_name FROM text_scores"),
    ).toEqual([{ SIMILARITY: 0.35, MODEL_NAME: "a-model" }]);
  });

  test("similar descriptions are suggested, the most similar first", async () => {
    const far = await report(asha, north(40));
    const near = await report(asha, north(10));
    client.compareTexts.mockImplementation(async (_text, others) => ({
      similarities: others.map((_other, index) => (index ? 0.95 : 0.7)),
      model,
    }));
    const id = await report(sunil);

    await runAll();

    const { possibleDuplicates } = await review(id);
    expect(ids(possibleDuplicates)).toEqual([far, near]);
    expect(possibleDuplicates[0]).toMatchObject({
      distanceM: 40,
      textSimilarity: 0.95,
      isPhotoSimilar: false,
    });
    expect((await review(id)).status).toBe("REPORTED");
  });

  test("the same view in the photo is enough", async () => {
    client.compareTexts.mockResolvedValue({ similarities: [0.1], model });
    client.fingerprint.mockResolvedValue({
      fingerprint: "00ff00ff00ff00ff",
      model,
    });
    const first = await report();
    const id = await report(sunil, {
      description: "A broken drain cover here",
    });

    await runAll();

    expect((await review(id)).possibleDuplicates).toMatchObject([
      { id: first, isPhotoSimilar: true },
    ]);
  });

  test.each(["khadda", "Shalejavalchya rastyavar motha khadda ahe"])(
    "the description %s does not rule anything out",
    async (description) => {
      client.compareTexts.mockResolvedValue({ similarities: [0.05], model });
      const first = await report();
      const id = await report(sunil, { description, ...north(20) });

      await runAll();

      const { possibleDuplicates, otherNearby } = await review(id);
      expect(possibleDuplicates).toMatchObject([
        { id: first, distanceM: 20, textSimilarity: null },
      ]);
      expect(otherNearby).toEqual([]);
      expect(client.compareTexts).not.toHaveBeenCalled();
    },
  );

  test("nothing is ruled out while the service is down", async () => {
    client.compareTexts.mockImplementation(unavailable);
    const first = await report();
    const id = await report(sunil);

    await runAll();

    expect(ids((await review(id)).possibleDuplicates)).toEqual([first]);
  });
});

async function addWaitingRepair(): Promise<{
  id: number;
  submissionId: number;
}> {
  const id = await report();
  await post(`/officer/issues/${id}/accept`, patil);
  await change("UPDATE issues SET priority = 'NORMAL' WHERE id = :id", { id });
  const assigned = await post(`/officer/issues/${id}/assign`, patil).send({
    contractorId: krishna.user.contractorId,
    deadline: "2027-12-31",
  });
  expect(assigned.status).toBe(201);
  await post(`/contractor/jobs/${id}/start`, krishna);
  return { id, submissionId: await submitRepair(id) };
}

async function submitRepair(id: number): Promise<number> {
  const response = await post(`/contractor/jobs/${id}/submissions`, krishna)
    .field({
      client_request_id: randomUUID(),
      captured_at: "2027-01-04T04:30:00.000Z",
    })
    .attach("photos", await takePhoto(), "photo.jpg");
  expect(response.status).toBe(201);
  return response.body.job.submissions.at(-1).id;
}

const sendSitePhoto = async (submissionId: number, by = patil) =>
  post(`/officer/submissions/${submissionId}/photos`, by)
    .field({
      client_request_id: randomUUID(),
      captured_at: "2027-01-04T04:30:00.000Z",
      device_lat: SANGLI.lat,
      device_lng: SANGLI.lng,
    })
    .attach("photo", await takePhoto(), "photo.jpg");

async function visit(submissionId: number, finding: string): Promise<number> {
  const sent = await sendSitePhoto(submissionId);
  const visitId = sent.body.issue.submissions.at(-1).visits.at(-1).id;
  const { path, ids } = await findingOf(visitId);
  const saved = await post(path, patil).send({
    ...ids,
    finding,
    notes: "Looked at it",
  });
  expect(saved.status).toBe(200);
  return visitId;
}

const decide = (
  id: number,
  action: "approve" | "reject",
  visitId: number,
  reason?: string,
) => post(`/admin/repairs/${id}/${action}`, boss).send({ visitId, reason });

describe("damage in the photos of a repair", () => {
  const damageFlags = () =>
    query<{ CLEARED: number; CLEAR_REASON: string | null }>(
      `SELECT CASE WHEN cleared_at IS NULL THEN 0 ELSE 1 END AS cleared,
              clear_reason
       FROM issue_flags WHERE flag_type = 'DAMAGE_VISIBLE' ORDER BY id`,
    );

  const repairsOf = async (id: number, by: Account) =>
    (
      await get(
        by === boss ? `/admin/repairs/${id}` : `/officer/issues/${id}/repairs`,
        by,
      )
    ).body;

  test("is a flag that the Officer sees after the own site photo", async () => {
    const { id, submissionId } = await addWaitingRepair();

    await runAll();

    expect(await damageFlags()).toEqual([{ CLEARED: 0, CLEAR_REASON: null }]);
    for (const view of [
      await repairsOf(id, patil),
      (await get(`/issues/${id}`, patil)).body,
      await review(id),
    ]) {
      expect(JSON.stringify(view)).not.toMatch(/DAMAGE|still be visible/);
    }
    expect(JSON.stringify(await repairsOf(id, boss))).toMatch(/DAMAGE_VISIBLE/);

    await sendSitePhoto(submissionId);
    expect(JSON.stringify(await repairsOf(id, patil))).toMatch(
      /DAMAGE_VISIBLE/,
    );
    expect(JSON.stringify(await repairsOf(id, kale))).not.toMatch(/DAMAGE/);
  });

  test("decides nothing and is not told to the contractor", async () => {
    const { id } = await addWaitingRepair();
    const before = await messages(krishna);

    await runAll();

    expect(await query("SELECT state FROM repair_submissions")).toEqual([
      { STATE: "SUBMITTED" },
    ]);
    expect((await review(id)).status).toBe("IN_PROGRESS");
    expect(await messages(krishna)).toEqual(before);
    const job = (await get(`/contractor/jobs/${id}`, krishna)).body;
    expect(JSON.stringify(job)).not.toMatch(/DAMAGE|still be visible/);
  });

  test.each([ROAD, SELFIE])(
    "nothing is shown when no pothole was found",
    async (verdict) => {
      client.validatePhoto.mockResolvedValue(verdict);
      const { id } = await addWaitingRepair();
      const { submissions } = (await repairsOf(id, boss)).issue;

      await runAll();

      expect(await damageFlags()).toEqual([]);
      expect((await repairsOf(id, boss)).issue.submissions).toEqual(
        submissions,
      );
    },
  );

  test("site photos are checked only when the finding is repaired", async () => {
    client.validatePhoto.mockResolvedValue(ROAD);
    const { submissionId } = await addWaitingRepair();
    await runAll();
    client.validatePhoto.mockClear();

    await visit(submissionId, "PARTLY_REPAIRED");
    await runAll();
    expect(client.validatePhoto).not.toHaveBeenCalled();

    client.validatePhoto.mockResolvedValue(POTHOLE);
    const sent = await sendSitePhoto(submissionId);
    const visitId = sent.body.issue.submissions.at(-1).visits.at(-1).id;
    const { path, ids } = await findingOf(visitId);
    await post(path, patil).send({
      ...ids,
      finding: "REPAIRED",
      notes: "Done now",
      differenceReason: "It was finished today",
    });
    await runAll();
    expect(
      await query(
        "SELECT inspection_id FROM issue_flags WHERE flag_type = 'DAMAGE_VISIBLE'",
      ),
    ).toEqual([{ INSPECTION_ID: visitId }]);
  });

  test.each(["approve", "reject"] as const)(
    "a decision to %s closes the flag",
    async (action) => {
      const { id, submissionId } = await addWaitingRepair();
      const visitId = await visit(submissionId, "REPAIRED");
      await runAll();
      expect(await damageFlags()).toHaveLength(2);

      const response = await decide(
        id,
        action,
        visitId,
        action === "reject" ? "The edges are open" : undefined,
      );

      expect(response.status).toBe(200);
      const text = `The repair was ${action === "approve" ? "approved" : "rejected"}`;
      expect(await damageFlags()).toEqual([
        { CLEARED: 1, CLEAR_REASON: text },
        { CLEARED: 1, CLEAR_REASON: text },
      ]);
      expect(
        await query(
          `SELECT actor_role, reason FROM audit_log
           WHERE action = 'FLAG_CLEARED' AND old_value = 'DAMAGE_VISIBLE'`,
        ),
      ).toEqual([
        { ACTOR_ROLE: "ADMIN", REASON: text },
        { ACTOR_ROLE: "ADMIN", REASON: text },
      ]);
    },
  );

  test("a result after the decision raises nothing", async () => {
    const { id, submissionId } = await addWaitingRepair();
    const visitId = await visit(submissionId, "REPAIRED");
    expect((await decide(id, "approve", visitId)).status).toBe(200);

    await runAll();

    expect(await damageFlags()).toEqual([]);
  });

  test("only an Admin may close the flag", async () => {
    const { id, submissionId } = await addWaitingRepair();
    await runAll();
    await sendSitePhoto(submissionId);
    const [flag] = await query<{ ID: number }>(
      "SELECT id FROM issue_flags WHERE flag_type = 'DAMAGE_VISIBLE'",
    );

    const response = await post(
      `/officer/issues/${id}/flags/${flag.ID}/clear`,
      patil,
    ).send({ reason: "Looks fine" });

    expect(response.status).toBe(403);
  });
});

describe("a repair that did not last", () => {
  async function addResolved(daysAgo: number): Promise<number> {
    const { id, submissionId } = await addWaitingRepair();
    const visitId = await visit(submissionId, "REPAIRED");
    expect((await decide(id, "approve", visitId)).status).toBe(200);
    await change(
      `UPDATE repair_submissions
       SET decided_at = decided_at - NUMTODSINTERVAL(:days, 'DAY')
       WHERE issue_id = :id`,
      { id, days: daysAgo },
    );
    return id;
  }

  test("is found 60 days later, without the AI service", async () => {
    const earlier = await addResolved(60);
    const id = await report(sunil, north(20));

    await runAll(recurrenceCheck(config.reports));

    const issue = await review(id);
    expect(issue.flags).toMatchObject([
      { type: "VALIDATION_PENDING" },
      { type: "RECURRING", relatedIssueId: earlier },
    ]);
    expect(issue.recurrence).toMatchObject({
      issueId: earlier,
      contractor: "Krishna Roadworks",
      distanceM: 20,
      repairCount: 1,
      radiusM: 50,
    });
    const own = await ownReport(id, sunil);
    expect(JSON.stringify(own)).not.toMatch(/Krishna|recurrence|RECURRING/);
    const atAdmin = (await get(`/issues/${id}`, boss)).body.issue;
    expect(atAdmin.recurrence.contractor).toBe("Krishna Roadworks");
  });

  test("is not found 120 days later", async () => {
    await addResolved(120);
    const id = await report(sunil, north(20));

    await runAll(recurrenceCheck(config.reports));

    const issue = await review(id);
    expect(issue.flags).toMatchObject([{ type: "VALIDATION_PENDING" }]);
    expect(issue.recurrence).toBeNull();
  });

  test("disappears when an Officer clears the flag", async () => {
    await addResolved(60);
    const id = await report(sunil);
    await runAll(recurrenceCheck(config.reports));
    const { flags } = await review(id);
    const flag = flags.find(
      ({ type }: { type: string }) => type === "RECURRING",
    );

    await post(`/officer/issues/${id}/flags/${flag.id}/clear`, patil).send({
      reason: "Another pothole",
    });

    expect((await review(id)).recurrence).toBeNull();
  });
});

test("every Admin is told about an outage", async () => {
  await createAccount({ ...admin, phone: "9876543290" }, "SYSTEM");
  client.validatePhoto.mockImplementation(unavailable);
  await report();
  await runUntilFailed();
  expect(
    await count(
      "SELECT id FROM notifications WHERE event_type = 'AI_UNAVAILABLE'",
    ),
  ).toBe(2);
});
