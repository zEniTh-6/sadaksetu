import { randomUUID } from "node:crypto";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import type { AiClient } from "../src/ai/AiClient";
import { createApp } from "../src/app";
import { insertIssue } from "../src/db/issues";
import { closePool, query, timeBind, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { timeInCity } from "../src/domain/workingDays";
import { aiChecks } from "../src/jobs/aiChecks";
import { lateWorkAlerts } from "../src/jobs/lateWorkAlerts";
import { runNextJob } from "../src/jobs/runJobs";
import {
  admin,
  auditRows,
  citizen,
  createAndLogin,
  officer,
  PASSWORD,
} from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";

jest.setTimeout(30_000);

const config = loadTestConfig();
const PLACE = { latitude: 16.8524, longitude: 74.5815 };
const AT_SITE = { device_lat: "16.8524", device_lng: "74.5815" };
const FAR = { device_lat: "16.8624", device_lng: "74.5815" };
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms);

interface Account {
  user: User;
  accessToken: string;
}

let app: Express;
let asha: Account;
let patil: Account;
let kale: Account;
let boss: Account;
let photo: Buffer;

beforeAll(async () => {
  await openTestDatabase();
  photo = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "gray" },
  })
    .jpeg()
    .toBuffer();
});
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(config);
  asha = await createAndLogin(app, citizen);
  patil = await createAndLogin(app, officer);
  kale = await createAndLogin(app, {
    ...officer,
    fullName: "Ravi Kale",
    phone: "9876543240",
  });
  boss = await createAndLogin(app, admin);
  jest.spyOn(console, "log").mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

const get = (path: string, { accessToken }: Account) =>
  request(app).get(path).auth(accessToken, { type: "bearer" });
const post = (path: string, { accessToken }: Account) =>
  request(app).post(path).auth(accessToken, { type: "bearer" });

function change(sql: string, binds: Record<string, string | number | Date>) {
  const typed = Object.entries(binds).map(([name, value]) => [
    name,
    value instanceof Date ? timeBind(value) : value,
  ]);
  return withTransaction((connection) =>
    connection.execute(sql, Object.fromEntries(typed)),
  );
}

async function sendReport(): Promise<number> {
  const sent = await post("/issues", asha)
    .field({
      description: "Deep pothole",
      lat: PLACE.latitude,
      lng: PLACE.longitude,
      client_request_id: randomUUID(),
      device_lat: "16.8526",
      device_lng: "74.5815",
      device_accuracy_m: "12",
    })
    .attach("photo", photo, "p.jpg");
  expect(sent.status).toBe(201);
  return sent.body.issue.id;
}

// Faster, for tests that do not need the photo of the report.
const addIssue = () =>
  withTransaction((connection) =>
    insertIssue(connection, {
      reporterId: asha.user.id,
      status: "REPORTED",
      description: "Deep pothole",
      ...PLACE,
    }),
  );

const ask = (id: number, body: object = { reason: "SUSPICIOUS" }) =>
  post(`/officer/issues/${id}/site-check`, patil).send(body);

async function addCheck(): Promise<{ id: number; checkId: number }> {
  const id = await addIssue();
  const asked = await ask(id).expect(201);
  return { id, checkId: asked.body.issue.siteChecks.at(-1).siteCheckId };
}

const sendPhoto = (
  checkId: number,
  fields: Record<string, string> = AT_SITE,
  who = kale,
) =>
  post(`/officer/site-checks/${checkId}/photos`, who)
    .field({
      client_request_id: randomUUID(),
      captured_at: new Date().toISOString(),
      ...fields,
    })
    .attach("photo", photo, "p.jpg");

const CONFIRMED = { finding: "CONFIRMED", size: "MEDIUM", notes: "By the bus" };
const NOT_FOUND = { finding: "NOT_FOUND", notes: "Both sides, 50 m each way" };

const sendFinding = (checkId: number, body: object, who = kale) =>
  post(`/officer/site-checks/${checkId}/finding`, who).send({
    clientRequestId: randomUUID(),
    ...body,
  });

async function visit(checkId: number, finding: object, who = kale) {
  await sendPhoto(checkId, AT_SITE, who).expect(201);
  await sendFinding(checkId, finding, who).expect(200);
}

const decide = (id: number, action: string, body: object = {}) =>
  post(`/officer/issues/${id}/${action}`, patil).send(body);
const reject = (id: number) =>
  decide(id, "reject", { reason: "WRONG_LOCATION" });

const addDetails = (
  id: number,
  fields: Record<string, string | number> = {},
  withPhoto = false,
  who = asha,
) => {
  const sent = post(`/issues/${id}/details`, who).field({
    details: "It is behind the tea stall",
    client_request_id: randomUUID(),
    ...fields,
  });
  return withPhoto ? sent.attach("photo", photo, "p.jpg") : sent;
};

async function askInfo(id: number): Promise<number> {
  await decide(id, "request-info", {
    message: "Where exactly is it?",
    clientRequestId: randomUUID(),
  }).expect(201);
  const [{ ID }] = await query<{ ID: number }>(
    "SELECT MAX(id) AS id FROM info_requests",
  );
  return ID;
}

const own = async (id: number) => (await get(`/issues/${id}`, asha)).body.issue;
const review = async (id: number) =>
  (await get(`/officer/issues/${id}`, patil)).body.issue;
const queueState = async (id: number) =>
  (await get("/officer/queue", patil)).body.issues.find(
    (issue: { id: number }) => issue.id === id,
  )?.reviewState;
const flagTypes = async (id: number) =>
  (await review(id)).flags.map(({ type }: { type: string }) => type);
const messagesTo = async ({ user }: Account) =>
  (
    await query<{ EVENT_TYPE: string; MESSAGE: string | null }>(
      `SELECT event_type, message FROM notifications
       WHERE user_id = :id ORDER BY id`,
      { id: user.id },
    )
  ).map((row) => [row.EVENT_TYPE, row.MESSAGE]);

describe("a site check", () => {
  test("of a suspicious report keeps it REPORTED until an Officer accepts it", async () => {
    const id = await sendReport();

    const asked = await ask(id, { reason: "SUSPICIOUS", note: "Third today" });

    expect(asked.status).toBe(201);
    expect(asked.body.issue).toMatchObject({
      status: "REPORTED",
      siteChecks: [
        {
          state: "OPEN",
          reason: "The report looks suspicious",
          note: "Third today",
          requestedBy: "Ravi Kulkarni",
        },
      ],
    });
    expect(await flagTypes(id)).toContain("PENDING_REVIEW");
    expect(await queueState(id)).toBe("CHECK_WAITING");
    const { siteChecks } = (await get("/officer/site-checks", kale)).body;
    expect(siteChecks).toMatchObject([{ id, hasOwnVisit: false }]);

    await visit(siteChecks[0].siteCheckId, CONFIRMED);

    expect(await queueState(id)).toBe("CHECK_DONE");
    const seen = await review(id);
    expect(seen.status).toBe("REPORTED");
    expect(seen.siteChecks[0]).toMatchObject({
      state: "FINISHED",
      visits: [
        {
          officer: "Ravi Kale",
          finding: "CONFIRMED",
          size: "MEDIUM",
          notes: "By the bus",
          photos: [{ distanceM: 0 }],
        },
      ],
    });
    expect(await messagesTo(patil)).toEqual([["SITE_CHECK_DONE", "Confirmed"]]);
    const image = await get(
      seen.siteChecks[0].visits[0].photos[0].photoUrl,
      patil,
    );
    expect(image.status).toBe(200);

    const accepted = await decide(id, "accept");
    expect(accepted.body.issue.status).toBe("ACKNOWLEDGED");
    expect(await flagTypes(id)).not.toContain("PENDING_REVIEW");
  });

  test("a clear report needs none", async () => {
    const id = await sendReport();
    expect(await queueState(id)).toBe("NEW");
    await decide(id, "accept").expect(200);
    expect(await query("SELECT id FROM site_checks")).toEqual([]);
  });

  test("shows the photo, the pin and the phone of the citizen", async () => {
    const id = await sendReport();
    await ask(id).expect(201);
    const { siteChecks } = (await get("/officer/site-checks", kale)).body;

    const { body } = await get(
      `/officer/site-checks/${siteChecks[0].siteCheckId}`,
      kale,
    );

    expect(body.siteCheck).toMatchObject({
      ...PLACE,
      photoUrl: `/issues/${id}/photo`,
      reporterPhone: {
        latitude: 16.8526,
        longitude: 74.5815,
        accuracyM: 12,
        distanceM: 22,
      },
    });
    expect(body.siteCheck).not.toHaveProperty("reporter");
  });

  test("needs a site photo, a size, and for nothing found where they looked", async () => {
    const { checkId } = await addCheck();
    expect((await sendFinding(checkId, CONFIRMED)).status).toBe(409);
    await sendPhoto(checkId).expect(201);

    for (const body of [
      { finding: "CONFIRMED" },
      { finding: "NOT_FOUND" },
      { finding: "NOT_FOUND", notes: "  " },
      { ...NOT_FOUND, size: "SMALL" },
      { finding: "REPAIRED" },
    ]) {
      expect((await sendFinding(checkId, body)).status).toBe(400);
    }

    await sendFinding(checkId, NOT_FOUND).expect(200);
  });

  test.each([
    ["far away", FAR, { isFarAway: true }, /The phone was 1112 m/],
    ["without a location", {}, { isLocationMissing: true }, /no location/],
  ])(
    "a photo %s is flagged and shown",
    async (_name, fields, facts, reason) => {
      const { id, checkId } = await addCheck();

      await sendPhoto(checkId, fields).expect(201);
      await sendPhoto(checkId, fields).expect(201);

      const { flags, siteChecks } = await review(id);
      expect(siteChecks[0].visits).toMatchObject([facts]);
      expect(
        flags.filter(
          ({ type }: { type: string }) => type === "LOCATION_MISMATCH",
        ),
      ).toMatchObject([{ reason: expect.stringMatching(reason) }]);
    },
  );

  test("only one is open for a report", async () => {
    const { id, checkId } = await addCheck();
    expect((await ask(id)).status).toBe(409);
    const both = await addIssue();
    const asked = await Promise.all([ask(both), ask(both)]);
    expect(asked.map(({ status }) => status).sort()).toEqual([201, 409]);

    await visit(checkId, NOT_FOUND);
    expect((await ask(id)).status).toBe(201);
  });

  test("of two Officers only the first counts, and a retry is saved once", async () => {
    const { id, checkId } = await addCheck();
    await sendPhoto(checkId, AT_SITE, kale).expect(201);
    await sendPhoto(checkId, AT_SITE, patil).expect(201);
    const same = { ...CONFIRMED, clientRequestId: randomUUID() };

    await sendFinding(checkId, same).expect(200);
    await sendFinding(checkId, same).expect(200);
    const second = await sendFinding(checkId, NOT_FOUND, patil);

    expect(second.status).toBe(409);
    expect(second.body.error).toEqual({
      code: "ISSUE_CHANGED",
      message: "Another Officer has already finished this site check.",
    });
    expect((await review(id)).siteChecks[0].visits).toMatchObject([
      { finding: "CONFIRMED" },
      { finding: null },
    ]);
    expect(await auditRows("FINDING_SAVED")).toHaveLength(1);
  });

  test("two findings at the same moment give one result", async () => {
    const { checkId } = await addCheck();
    await sendPhoto(checkId, AT_SITE, kale).expect(201);
    await sendPhoto(checkId, AT_SITE, patil).expect(201);
    const both = await Promise.all([
      sendFinding(checkId, CONFIRMED, kale),
      sendFinding(checkId, NOT_FOUND, patil),
    ]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  test.each([
    ["accepted", "The report was accepted"],
    ["rejected", "The report was rejected"],
    ["withdrawn", "The citizen withdrew the report"],
    ["linked", "The report was linked to another one"],
  ])(
    "ends when the report is %s, and a late finding is refused",
    async (how, reason) => {
      const { id, checkId } = await addCheck();
      await sendPhoto(checkId).expect(201);

      const ended =
        how === "accepted"
          ? await decide(id, "accept")
          : how === "rejected"
            ? await reject(id)
            : how === "withdrawn"
              ? await post(`/issues/${id}/withdraw`, asha).send({
                  reason: "SENT_BY_MISTAKE",
                })
              : await decide(id, "link-duplicate", {
                  mainIssueId: await addIssue(),
                  reason: "The same pothole",
                });
      expect(ended.status).toBe(200);

      for (const late of [
        await sendFinding(checkId, CONFIRMED),
        await sendPhoto(checkId),
      ]) {
        expect(late.status).toBe(409);
        expect(late.body.error).toEqual({
          code: "ISSUE_CHANGED",
          message: `This site check is no longer needed. ${reason}.`,
        });
      }
      expect((await get("/officer/site-checks", kale)).body.siteChecks).toEqual(
        [],
      );
      expect(await messagesTo(kale)).toEqual([
        ["SITE_CHECK_CANCELLED", reason],
      ]);
      expect(await flagTypes(id)).not.toContain("PENDING_REVIEW");
      expect(await auditRows("SITE_CHECK_CANCELLED")).toHaveLength(1);
    },
  );

  test("is for Officers, about a report that is being reviewed", async () => {
    const { id, checkId } = await addCheck();
    for (const who of [asha, boss]) {
      expect((await get("/officer/site-checks", who)).status).toBe(403);
      expect((await sendPhoto(checkId, AT_SITE, who)).status).toBe(403);
    }
    expect((await ask(id, { reason: "OTHER" })).status).toBe(400);
    expect((await ask(99999)).status).toBe(404);
    const accepted = await addIssue();
    await decide(accepted, "accept").expect(200);
    expect((await ask(accepted)).status).toBe(409);
  });

  test("the citizen learns that somebody looks, and nothing else", async () => {
    const id = await sendReport();
    await ask(id, { reason: "SUSPICIOUS", note: "Third today" }).expect(201);
    expect((await own(id)).isSiteCheckPlanned).toBe(true);
    const { siteChecks } = (await get("/officer/site-checks", kale)).body;
    await visit(siteChecks[0].siteCheckId, NOT_FOUND);

    const seen = await get(`/issues/${id}`, asha);

    expect(seen.body.issue.isSiteCheckPlanned).toBe(false);
    expect(seen.text).not.toMatch(
      /Kale|Patil|suspicious|Third today|50 m each way|PENDING_REVIEW|NOT_FOUND|siteChecks/i,
    );
    const { photoUrl } = (await review(id)).siteChecks[0].visits[0].photos[0];
    expect((await get(photoUrl, asha)).status).toBe(403);
    const photoId = photoUrl.split("/").at(-1);
    expect(
      (await get(`/feed/issues/${id}/photos/${photoId}`, asha)).status,
    ).toBe(404);
    expect(await messagesTo(asha)).toEqual([]);
  });

  test("its site photo can never become public", async () => {
    const id = await sendReport();
    await ask(id).expect(201);
    const { siteChecks } = (await get("/officer/site-checks", kale)).body;
    await visit(siteChecks[0].siteCheckId, CONFIRMED);
    await decide(id, "accept").expect(200);
    const { photoUrl } = (await review(id)).siteChecks[0].visits[0].photos[0];
    const photoId = photoUrl.split("/").at(-1);
    const published = await post(
      `/officer/issues/${id}/photos/${photoId}/publish`,
      patil,
    );
    expect(published.status).toBeGreaterThanOrEqual(400);
    const [row] = await query<{ IS_PUBLIC: number }>(
      "SELECT is_public FROM issue_photos WHERE kind = 'INSPECTION'",
    );
    expect(row.IS_PUBLIC).toBe(0);
  });
});

describe("the visits of an Officer", () => {
  const listed = async (who = patil) =>
    (await get("/officer/site-checks", who)).body.siteChecks;

  test("say when a check is dangerous or waits too long", async () => {
    await addCheck();
    const risky = await addIssue();
    await ask(risky, { reason: "HIGH_RISK" }).expect(201);
    expect(await listed()).toMatchObject([
      { isHighRisk: false, isWaitingLong: false },
      { isHighRisk: true, isWaitingLong: false },
    ]);

    await change("UPDATE site_checks SET created_at = :at WHERE :one = 1", {
      at: ago(10 * DAY),
      one: 1,
    });
    expect(await listed()).toMatchObject([
      { isWaitingLong: true },
      { isWaitingLong: true },
    ]);
  });

  test("tell others when a check was started, without a name, and block nobody", async () => {
    const { checkId } = await addCheck();
    await sendPhoto(checkId, AT_SITE, kale).expect(201);

    const seen = await get("/officer/site-checks", patil);
    expect(seen.body.siteChecks).toMatchObject([
      { hasOwnVisit: false, otherStartedAt: expect.any(String) },
    ]);
    expect(seen.text).not.toMatch(/Ravi Kale/);
    expect(await listed(kale)).toMatchObject([
      { hasOwnVisit: true, otherStartedAt: null },
    ]);

    await visit(checkId, CONFIRMED, patil);
    expect(await listed(kale)).toEqual([]);
  });

  test("forget a start of another day", async () => {
    const { checkId } = await addCheck();
    await sendPhoto(checkId, AT_SITE, kale).expect(201);
    await change(
      "UPDATE site_inspections SET created_at = :at WHERE :one = 1",
      { at: ago(DAY), one: 1 },
    );
    expect(await listed()).toMatchObject([{ otherStartedAt: null }]);
  });
});

describe("a late site check", () => {
  // Wednesday 6 January 2027, and a holiday on Thursday the 7th.
  const asked = timeInCity("2027-01-06", 10);

  async function remind(day: string) {
    const settings = { ...config, deadlines: config.deadlines };
    await change(
      `INSERT INTO jobs (job_type, state, attempts, max_attempts, run_at,
                         created_at)
       VALUES ('SEND_REMINDERS', 'QUEUED', 0, 3, :at, :at)`,
      { at: ago(DAY) },
    );
    await runNextJob(lateWorkAlerts(settings, () => timeInCity(day, 10)));
  }
  const reminders = () =>
    query<{ USER_ID: number; SITE_CHECK_COUNT: number }>(
      `SELECT user_id, site_check_count FROM notifications
       WHERE event_type = 'REMINDER' ORDER BY user_id`,
    );
  const addPeriod = (type: string, first: string, last: string) =>
    change(
      `INSERT INTO calendar_periods (name, period_type, first_day, last_day,
                                     applies_to_high, created_at)
       VALUES ('Test', :type, TO_DATE(:first, 'YYYY-MM-DD'),
               TO_DATE(:last, 'YYYY-MM-DD'), :high, SYSTIMESTAMP)`,
      {
        type,
        first,
        last,
        high: type === "RESTRICTED" ? 1 : 0,
      },
    );

  async function addOldCheck() {
    await addCheck();
    await change("UPDATE site_checks SET created_at = :at WHERE :one = 1", {
      at: asked,
      one: 1,
    });
  }

  test("is one line in the daily reminder, after holidays and Sundays", async () => {
    await addOldCheck();
    await addPeriod("HOLIDAY", "2027-01-07", "2027-01-07");

    // Friday is the first working day and Saturday the second.
    await remind("2027-01-09");
    expect(await reminders()).toEqual([]);
    await remind("2027-01-10");
    expect(await reminders()).toEqual([]);
    await remind("2027-01-11");

    const officers = [patil.user.id, kale.user.id].sort((a, b) => a - b);
    expect(await reminders()).toEqual(
      officers.map((id) => ({ USER_ID: id, SITE_CHECK_COUNT: 1 })),
    );
    expect(
      await query(
        "SELECT id FROM notifications WHERE event_type <> 'REMINDER'",
      ),
    ).toEqual([]);
    const { notifications } = (await get("/me/notifications", kale)).body;
    expect(notifications[0].lateCounts).toMatchObject({ siteChecks: 1 });
  });

  test("does not wait for the end of the monsoon", async () => {
    await addOldCheck();
    await addPeriod("RESTRICTED", "2027-01-01", "2027-03-01");
    await remind("2027-01-09");
    expect(await reminders()).toHaveLength(2);
  });
});

describe("answering a question", () => {
  test("goes back to the Officers, and only once for each question", async () => {
    const id = await sendReport();
    const questionId = await askInfo(id);
    expect(await queueState(id)).toBe("ANSWER_WAITING");
    expect((await own(id)).questions).toMatchObject([
      { id: questionId, question: "Where exactly is it?", canAnswer: true },
    ]);
    const fields = {
      info_request_id: questionId,
      captured_at: new Date().toISOString(),
      client_request_id: randomUUID(),
    };

    const sent = await addDetails(id, fields, true);

    expect(sent.status).toBe(201);
    expect(sent.body.issue.questions).toMatchObject([
      { answer: "It is behind the tea stall", canAnswer: false },
    ]);
    expect((await addDetails(id, fields, true)).status).toBe(200);
    expect(await queueState(id)).toBe("ANSWERED");
    expect((await messagesTo(patil)).at(-1)).toEqual(["DETAIL_ADDED", null]);
    const { infoRequests } = await review(id);
    expect(infoRequests).toMatchObject([
      { answer: "It is behind the tea stall", isUnanswered: false },
    ]);
    expect((await get(infoRequests[0].photo.photoUrl, patil)).status).toBe(200);
    const again = await addDetails(id, { info_request_id: questionId });
    expect(again.status).toBe(409);

    const second = await askInfo(id);
    await addDetails(id, { info_request_id: second }).expect(201);
    expect(await auditRows("DETAIL_ADDED")).toHaveLength(2);
  });

  test("the new photo has the usual checks", async () => {
    const id = await sendReport();
    const other = await sendReport();
    await change("DELETE FROM jobs WHERE :one = 1", { one: 1 });
    const questionId = await askInfo(id);
    await addDetails(
      id,
      {
        info_request_id: questionId,
        captured_at: new Date().toISOString(),
        ...FAR,
      },
      true,
    ).expect(201);
    const jobs = await query<{ JOB_TYPE: string }>(
      "SELECT job_type FROM jobs ORDER BY job_type",
    );
    expect(jobs.map((job) => job.JOB_TYPE)).toEqual([
      "AI_CHECK",
      "LOCATION_CHECK",
      "PHOTO_HASH_CHECK",
    ]);
    expect(other).toBeGreaterThan(id);

    const client = {
      validatePhoto: async () => ({
        verdict: "INVALID",
        reason: "SCREEN",
        confidence: 0.9,
        boxes: [],
        model: { name: "test", version: "1" },
      }),
      fingerprint: async () => ({
        fingerprint: "0".repeat(16),
        model: { name: "test", version: "1" },
      }),
    } as unknown as AiClient;
    const { AI_CHECK } = aiChecks(client, config.reports);
    await change("DELETE FROM jobs WHERE job_type <> 'AI_CHECK' AND :one = 1", {
      one: 1,
    });
    await runNextJob({ AI_CHECK });

    expect(await flagTypes(id)).toEqual(
      expect.arrayContaining(["VALIDATION_PENDING", "AI_INVALID"]),
    );
    // Only the photo of the report is asked about.
    expect((await own(id)).photoDoubt).toBeNull();
    expect((await messagesTo(asha)).map(([event]) => event)).toEqual([
      "INFO_REQUESTED",
    ]);
  });

  test("nothing happens without an answer, and the Officer sees it", async () => {
    const id = await sendReport();
    const questionId = await askInfo(id);
    await change("UPDATE info_requests SET created_at = :at WHERE id = :id", {
      id: questionId,
      at: ago(14 * DAY),
    });

    expect(await queueState(id)).toBe("NO_ANSWER");
    expect(await review(id)).toMatchObject({
      status: "REPORTED",
      closure: null,
      infoRequests: [{ isUnanswered: true }],
    });
    expect((await own(id)).questions[0].canAnswer).toBe(false);
    const late = await addDetails(id, { info_request_id: questionId });
    expect(late.status).toBe(409);
    expect(late.body.error.message).toMatch(/time to add details is over/);
  });

  test("is refused after the decision, and for someone else", async () => {
    const id = await sendReport();
    const questionId = await askInfo(id);
    const stranger = await createAndLogin(app, {
      ...citizen,
      phone: "9876543220",
    });
    const fields = { info_request_id: questionId };
    expect((await addDetails(id, fields, false, stranger)).status).toBe(404);
    expect((await addDetails(id)).status).toBe(409);
    await decide(id, "accept").expect(200);
    const late = await addDetails(id, fields);
    expect([late.status, late.body.error.code]).toEqual([409, "ISSUE_CHANGED"]);
  });
});

describe("details after a rejection", () => {
  const undo = (id: number, detailId: number, action = "undo", who = boss) =>
    post(`/admin/rejections/${id}/${action}`, who).send({
      detailId,
      reason: "The new photo shows it",
    });
  const list = async () =>
    (await get("/admin/rejections", boss)).body.rejections;

  async function addRejected(): Promise<{ id: number; detailId: number }> {
    const { id, checkId } = await addCheck();
    await visit(checkId, NOT_FOUND);
    await reject(id).expect(200);
    await addDetails(id).expect(201);
    const { issue } = (await get(`/admin/rejections/${id}`, boss)).body;
    return { id, detailId: issue.detail.id };
  }

  test("do not use up the answer to a question, nor the other way round", async () => {
    const id = await sendReport();
    const questionId = await askInfo(id);
    await addDetails(id, { info_request_id: questionId }).expect(201);
    await reject(id).expect(200);
    expect((await own(id)).rejection).toMatchObject({
      canAdd: true,
      detail: null,
    });

    await addDetails(id).expect(201);

    expect((await own(id)).rejection).toMatchObject({
      canAdd: false,
      detail: { details: "It is behind the tea stall", decisionReason: null },
    });
    expect((await addDetails(id)).status).toBe(409);
  });

  test("wait for an Admin, who sees the whole story", async () => {
    const { id } = await addRejected();

    expect(await list()).toMatchObject([
      {
        id,
        details: "It is behind the tea stall",
        waitingSince: expect.any(String),
      },
    ]);
    expect((await messagesTo(boss)).at(-1)).toEqual(["DETAIL_ADDED", null]);
    const { issue } = (await get(`/admin/rejections/${id}`, boss)).body;
    expect(issue).toMatchObject({
      closure: { type: "REJECTED" },
      rejectedBy: "Ravi Kulkarni",
      siteChecks: [{ visits: [{ finding: "NOT_FOUND" }] }],
      detail: { decision: null },
    });
    const { photoUrl } = issue.siteChecks[0].visits[0].photos[0];
    expect((await get(photoUrl, boss)).status).toBe(200);
    expect(await queueState(id)).toBeUndefined();
  });

  test("an undone rejection goes back to the review", async () => {
    const { id, detailId } = await addRejected();

    const undone = await undo(id, detailId);

    expect(undone.status).toBe(200);
    expect(undone.body.issue).toMatchObject({
      status: "REPORTED",
      closure: null,
      detail: { decision: "UNDONE" },
    });
    expect(await list()).toEqual([]);
    expect(await queueState(id)).toBeDefined();
    expect((await review(id)).rejectionDetails).toMatchObject([
      { details: "It is behind the tea stall", decision: "UNDONE" },
    ]);
    const told = ["REJECTION_UNDONE", "The new photo shows it"];
    expect((await messagesTo(asha)).at(-1)).toEqual(told);
    expect((await messagesTo(patil)).at(-1)).toEqual(told);
    expect(await auditRows("REJECTION_UNDONE")).toMatchObject([
      { ACTOR_ROLE: "ADMIN", OLD_VALUE: "REJECTED", NEW_VALUE: "REPORTED" },
    ]);
    expect((await ask(id)).status).toBe(201);
    expect((await undo(id, detailId)).status).toBe(409);
  });

  test("a kept rejection tells the citizen why, and is final", async () => {
    const { id, detailId } = await addRejected();

    const kept = await undo(id, detailId, "keep");

    expect(kept.body.issue).toMatchObject({
      closure: { type: "REJECTED" },
      detail: { decision: "KEPT" },
    });
    expect((await own(id)).rejection).toMatchObject({
      canAdd: false,
      detail: { decisionReason: "The new photo shows it" },
    });
    expect((await messagesTo(asha)).at(-1)).toEqual([
      "REJECTION_KEPT",
      "The new photo shows it",
    ]);
    expect(await auditRows("REJECTION_KEPT")).toHaveLength(1);
    expect(await list()).toEqual([]);
    expect((await addDetails(id)).status).toBe(409);
  });

  test("have their own time, which starts with the rejection", async () => {
    const id = await addIssue();
    await reject(id).expect(200);
    await change("UPDATE issues SET closed_at = :at WHERE id = :id", {
      id,
      at: ago(14 * DAY),
    });
    expect((await own(id)).rejection.canAdd).toBe(false);
    expect((await addDetails(id)).status).toBe(409);
  });

  test("only an Admin decides, with a reason", async () => {
    const { id, detailId } = await addRejected();
    for (const who of [patil, asha]) {
      expect((await undo(id, detailId, "undo", who)).status).toBe(403);
    }
    const without = await post(`/admin/rejections/${id}/undo`, boss).send({
      detailId,
    });
    expect(without.status).toBe(400);
    expect((await undo(id, detailId + 1)).status).toBe(404);
    const both = await Promise.all([
      undo(id, detailId),
      undo(id, detailId, "keep"),
    ]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  test("a withdrawn or linked report cannot come back", async () => {
    const withdrawn = await addIssue();
    await post(`/issues/${withdrawn}/withdraw`, asha)
      .send({ reason: "SENT_BY_MISTAKE" })
      .expect(200);
    const linked = await addIssue();
    await decide(linked, "link-duplicate", {
      mainIssueId: await addIssue(),
      reason: "The same pothole",
    }).expect(200);

    for (const id of [withdrawn, linked]) {
      expect((await own(id)).rejection).toBeNull();
      expect((await addDetails(id)).status).toBe(409);
      expect((await get(`/admin/rejections/${id}`, boss)).status).toBe(404);
      expect((await undo(id, 1)).status).toBe(404);
    }
  });
});

test("a contractor sees nothing of a site check", async () => {
  const krishna = await createAndLogin(app, {
    role: "CONTRACTOR",
    fullName: "Nitin Jadhav",
    phone: "9876543230",
    password: PASSWORD,
    companyName: "Krishna Roadworks",
  });
  const { checkId } = await addCheck();
  expect((await get(`/officer/site-checks/${checkId}`, krishna)).status).toBe(
    403,
  );
});
