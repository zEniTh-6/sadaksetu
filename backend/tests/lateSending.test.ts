import { randomUUID } from "node:crypto";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app";
import { insertIssue } from "../src/db/issues";
import { closePool, query, timeBind, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import {
  addWorkingDays,
  dayInCity,
  previousDay,
  type Day,
} from "../src/domain/workingDays";
import { progressChecks } from "../src/jobs/progressCheck";
import { runNextJob } from "../src/jobs/runJobs";
import { admin, citizen, createAndLogin, officer, PASSWORD } from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";
import { revisitFields } from "./visits";

// What a phone sends after a time without signal.
jest.setTimeout(30_000);

const config = loadTestConfig();
config.reports.phoneTime = { clockLimitMinutes: 10, ageLimitHours: 72 };
const PLACE = { latitude: 16.8524, longitude: 74.5815 };
const AT_SITE = { device_lat: "16.8524", device_lng: "74.5815" };
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);
const today = () => dayInCity(new Date());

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
let warana: Account;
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
  sunil = await createAndLogin(app, { ...citizen, phone: "9876543220" });
  patil = await createAndLogin(app, officer);
  kale = await createAndLogin(app, { ...officer, phone: "9876543240" });
  boss = await createAndLogin(app, admin);
  krishna = await addContractor("Krishna Roadworks", "9876543230");
  warana = await addContractor("Warana Infra", "9876543231");
  jest.spyOn(console, "log").mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

const addContractor = (companyName: string, phone: string) =>
  createAndLogin(app, {
    role: "CONTRACTOR",
    fullName: "Nitin Jadhav",
    phone,
    password: PASSWORD,
    companyName,
  });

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

const addIssue = (status: "REPORTED" | "ACKNOWLEDGED" = "ACKNOWLEDGED") =>
  withTransaction((connection) =>
    insertIssue(connection, {
      reporterId: asha.user.id,
      status,
      description: "Deep pothole",
      ...PLACE,
    }),
  );

const workingDay = (count: number) =>
  addWorkingDays(today(), count, "NORMAL", {
    weeklyDaysOff: ["SUNDAY"],
    periods: [],
  })!.day;

async function addJob(): Promise<{ id: number; jobId: number }> {
  const id = await addIssue();
  await change("UPDATE issues SET priority = 'NORMAL' WHERE id = :id", { id });
  await post(`/officer/issues/${id}/assign`, patil)
    .send({
      contractorId: krishna.user.contractorId,
      deadline: workingDay(7),
    })
    .expect(201);
  return { id, jobId: await openJob(id, krishna) };
}

async function openJob(id: number, contractor: Account): Promise<number> {
  const found = await get(`/contractor/jobs/${id}`, contractor).expect(200);
  return found.body.job.jobId;
}

const start = (id: number, body: object = {}, who = krishna) =>
  post(`/contractor/jobs/${id}/start`, who).send(body);

async function addStartedJob(startedAt = new Date()) {
  const job = await addJob();
  await start(job.id).expect(200);
  await change("UPDATE assignments SET started_at = :at WHERE id = :id", {
    id: job.jobId,
    at: startedAt,
  });
  return job;
}

const reassign = (id: number, contractor: Account) =>
  post(`/officer/issues/${id}/reassign`, patil)
    .send({
      contractorId: contractor.user.contractorId,
      deadline: workingDay(7),
      reason: "No progress",
    })
    .expect(201);

interface Times {
  takenAt?: Date;
  clock?: Date;
}

const timeFields = ({ takenAt = new Date(), clock = new Date() }: Times) => ({
  captured_at: takenAt.toISOString(),
  device_time: clock.toISOString(),
});

const sendProgress = (
  { id, jobId }: { id: number; jobId: number },
  times: Times = {},
  who = krishna,
) =>
  post(`/contractor/jobs/${id}/progress`, who)
    .field({
      client_request_id: randomUUID(),
      job_id: jobId,
      ...timeFields(times),
    })
    .attach("photo", photo, "p.jpg");

const sendRepair = (
  { id, jobId }: { id: number; jobId: number },
  times: Times = {},
  requestId: string = randomUUID(),
) =>
  post(`/contractor/jobs/${id}/submissions`, krishna)
    .field({
      client_request_id: requestId,
      job_id: jobId,
      ...timeFields(times),
    })
    .attach("photos", photo, "p.jpg");

async function addWaitingRepair() {
  const job = await addStartedJob();
  const sent = await sendRepair(job).expect(201);
  return { ...job, submissionId: sent.body.job.submissions[0].id as number };
}

const sendSitePhoto = (
  submissionId: number,
  fields: Record<string, string | number> = {},
  who = patil,
) =>
  post(`/officer/submissions/${submissionId}/photos`, who)
    .field({
      client_request_id: randomUUID(),
      ...AT_SITE,
      ...timeFields({}),
      ...fields,
    })
    .attach("photo", photo, "p.jpg");

const sendFinding = (submissionId: number, body: object = {}, who = patil) =>
  post(`/officer/submissions/${submissionId}/finding`, who).send({
    clientRequestId: randomUUID(),
    finding: "REPAIRED",
    ...body,
  });

async function findVisitId(): Promise<number> {
  const [{ ID }] = await query<{ ID: number }>(
    "SELECT MAX(id) AS id FROM site_inspections",
  );
  return ID;
}

const decide = (
  id: number,
  action: "approve" | "reject" | "ask-visit",
  visitId: number,
  reason?: string,
) => post(`/admin/repairs/${id}/${action}`, boss).send({ visitId, reason });

const flags = async (type: string) =>
  (
    await query<{ REASON: string; CLEARED_AT: Date | null }>(
      `SELECT reason, cleared_at FROM issue_flags
       WHERE flag_type = :type ORDER BY id`,
      { type },
    )
  ).map((row) => [row.REASON, row.CLEARED_AT ? "closed" : "open"]);

const count = async (table: string) =>
  (await query(`SELECT id FROM ${table}`)).length;

describe("a start of work without signal", () => {
  test("starts when it arrives, and keeps the phone's time next to it", async () => {
    const { id, jobId } = await addJob();
    const pressedAt = ago(5 * HOUR);

    const response = await start(id, {
      jobId,
      startedAt: pressedAt,
      deviceTime: new Date(),
    });

    expect(response.status).toBe(200);
    const { startedAt, phoneStartedAt } = response.body.job;
    expect(Date.now() - Date.parse(startedAt)).toBeLessThan(MINUTE);
    expect(phoneStartedAt).toBe(pressedAt.toISOString());
    const atOfficer = await get(`/officer/issues/${id}/assignment`, patil);
    expect(atOfficer.body.issue.job).toMatchObject({
      startedAt,
      phoneStartedAt,
    });
    const atAdmin = await get(`/admin/escalations/${id}`, boss);
    expect(atAdmin.body.issue).toMatchObject({ startedAt, phoneStartedAt });
    expect(await flags("TIME_MISMATCH")).toEqual([]);
    expect((await start(id, { jobId })).status).toBe(200);
  });

  test("a wrong clock is flagged and does not stop the start", async () => {
    const { id, jobId } = await addJob();
    const wrong = ago(2 * DAY);

    await start(id, { jobId, startedAt: wrong, deviceTime: wrong }).expect(200);

    expect(await flags("TIME_MISMATCH")).toEqual([
      ["Start of work: The phone's clock was 2 days behind", "open"],
    ]);
  });

  test("is refused with the reason when the job has another contractor", async () => {
    const { id, jobId } = await addJob();
    await reassign(id, warana);

    const refused = await start(id, { jobId });

    expect(refused.status).toBe(409);
    expect(refused.body.error).toEqual({
      code: "ISSUE_CHANGED",
      message: expect.stringMatching(/no longer yours/),
    });
    expect(refused.text).not.toMatch(/Warana/);
    const stranger = await start(id, { jobId }, warana);
    expect(stranger.status).toBe(404);
  });
});

describe("photos for a job that changed", () => {
  test("are refused after the job went to someone else, or was cancelled", async () => {
    const moved = await addStartedJob();
    await reassign(moved.id, warana);
    const closed = await addJob();
    await post(`/officer/issues/${closed.id}/reject`, patil)
      .send({ reason: "NOT_CITY_ROAD" })
      .expect(200);

    const late = await sendProgress(moved);
    const cancelled = await sendRepair(closed);

    expect([late.status, late.body.error.code]).toEqual([409, "ISSUE_CHANGED"]);
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.error.message).toMatch(/was cancelled/);
    expect(await count("progress_updates")).toBe(0);
  });

  test("do not count for a new round of the same contractor", async () => {
    const old = await addStartedJob();
    await reassign(old.id, warana);
    await reassign(old.id, krishna);
    await start(old.id).expect(200);

    const refused = await sendRepair(old);

    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/Open the job and make it/);
    const jobId = await openJob(old.id, krishna);
    await sendRepair({ id: old.id, jobId }).expect(201);
  });

  test("that were saved before are not refused when the answer was lost", async () => {
    const job = await addStartedJob();
    const requestId = randomUUID();
    await sendRepair(job, {}, requestId).expect(201);
    await sendSitePhoto(
      (await query<{ ID: number }>("SELECT id FROM repair_submissions"))[0].ID,
    ).expect(201);
    const visitId = await findVisitId();
    await change(
      `UPDATE site_inspections SET finding = 'REPAIRED',
              finished_at = SYSTIMESTAMP WHERE id = :id`,
      { id: visitId },
    );
    await decide(job.id, "approve", visitId).expect(200);

    const again = await sendRepair(job, {}, requestId);

    expect(again.status).toBe(200);
    expect(again.body.job).toBeNull();
    expect(await count("repair_submissions")).toBe(1);
    const other = await sendRepair(job);
    expect(other.body.error.message).toMatch(/repair was approved/);
  });
});

describe("the day of a progress photo", () => {
  const yesterday = previousDay(today());
  const noon = (day: Day) => new Date(`${day}T12:00:00+05:30`);

  const workDays = async () =>
    (
      await query<{ DAY: Day }>(
        "SELECT TO_CHAR(work_date, 'YYYY-MM-DD') AS day FROM progress_updates",
      )
    ).map(({ DAY: day }) => day);

  async function addMissedJob() {
    const job = await addStartedJob(ago(3 * DAY));
    await change(
      `INSERT INTO issue_flags (issue_id, flag_type, raised_source, reason,
                                assignment_id, work_date, created_at)
       VALUES (:id, 'MISSED_PROGRESS', 'SYSTEM', 'Missed', :job_id,
               TO_DATE(:day, 'YYYY-MM-DD'), SYSTIMESTAMP)`,
      { id: job.id, job_id: job.jobId, day: yesterday },
    );
    return job;
  }

  test("is the day it was taken, and its alert closes", async () => {
    const job = await addMissedJob();

    await sendProgress(job, { takenAt: noon(yesterday) }).expect(201);

    expect(await workDays()).toEqual([yesterday]);
    expect(await flags("MISSED_PROGRESS")).toEqual([["Missed", "closed"]]);
    expect(await flags("TIME_MISMATCH")).toEqual([]);
  });

  test("a photo of today leaves the alert of yesterday open", async () => {
    const job = await addMissedJob();
    await sendProgress(job).expect(201);
    expect(await flags("MISSED_PROGRESS")).toEqual([["Missed", "open"]]);
  });

  test("a wrong clock is corrected, flagged, and leaves the alert to the Officer", async () => {
    const job = await addMissedJob();
    const wrong = (at: Date) => new Date(at.getTime() - 5 * DAY);

    await sendProgress(job, {
      takenAt: wrong(noon(yesterday)),
      clock: wrong(new Date()),
    }).expect(201);

    expect(await workDays()).toEqual([yesterday]);
    expect(await flags("TIME_MISMATCH")).toEqual([
      ["Progress photo: The phone's clock was 5 days behind", "open"],
    ]);
    expect(await flags("MISSED_PROGRESS")).toEqual([["Missed", "open"]]);
    const [row] = await query<{ CAPTURED_AT: Date }>(
      "SELECT captured_at FROM issue_photos WHERE kind = 'PROGRESS'",
    );
    expect(row.CAPTURED_AT).toEqual(wrong(noon(yesterday)));
  });

  test("is never before the start or in the future", async () => {
    const job = await addStartedJob(ago(MINUTE));

    await sendProgress(job, { takenAt: ago(2 * DAY) }).expect(201);
    await sendProgress(job, { takenAt: ago(-2 * DAY) }).expect(201);

    expect(await workDays()).toEqual([today(), today()]);
    expect(await flags("TIME_MISMATCH")).toEqual([
      ["Progress photo: The photo was taken before the work started", "open"],
      [expect.stringMatching(/future/), "open"],
    ]);
  });

  test("a photo after an offline start is not before the start", async () => {
    const { id, jobId } = await addJob();
    await start(id, {
      jobId,
      startedAt: ago(30 * HOUR),
      deviceTime: new Date(),
    }).expect(200);

    await sendProgress({ id, jobId }, { takenAt: ago(29 * HOUR) }).expect(201);

    expect(await workDays()).toEqual([today()]);
    expect(await flags("TIME_MISMATCH")).toEqual([]);
  });

  test("a doubtful photo does not stop the evening check", async () => {
    const job = await addStartedJob(ago(5 * DAY));
    const wrong = (at: Date) => new Date(at.getTime() - HOUR);
    const day = previousDay(today());
    await sendProgress(job, {
      takenAt: wrong(noon(day)),
      clock: wrong(new Date()),
    }).expect(201);
    await change(
      `INSERT INTO jobs (job_type, entity_id, state, attempts, max_attempts,
                         run_at, created_at)
       VALUES ('CHECK_PROGRESS', :day, 'QUEUED', 0, 3,
               SYSTIMESTAMP, SYSTIMESTAMP)`,
      { day: Number(day.replaceAll("-", "")) },
    );

    const everyDay = { ...config.deadlines, weeklyDaysOff: [] };
    await runNextJob(progressChecks(20, everyDay));

    expect(await flags("MISSED_PROGRESS")).toHaveLength(1);
  });
});

describe("a repair that was photographed in time and arrives too late", () => {
  async function addLateRepair() {
    const job = await addStartedJob(ago(6 * DAY));
    const deadline = dayInCity(ago(2 * DAY));
    await change(
      `UPDATE deadline_events SET created_at = :at,
              deadline_on = TO_DATE(:deadline, 'YYYY-MM-DD')
       WHERE assignment_id = :id`,
      { id: job.jobId, at: ago(8 * DAY), deadline },
    );
    const takenAt = ago(2 * DAY);
    const sent = await sendRepair(job, { takenAt }).expect(201);
    const submissionId: number = sent.body.job.submissions[0].id;
    const lateArrival = {
      takenAt: expect.any(String),
      receivedAt: expect.any(String),
      deadline,
    };
    return { ...job, submissionId, takenAt, lateArrival };
  }

  test("shows both times to the Admin on both pages", async () => {
    const { id, submissionId, lateArrival, takenAt } = await addLateRepair();
    const list = (await get("/admin/escalations", boss)).body;
    expect(list.paused).toMatchObject([{ id, lateArrival }]);
    const escalation = await get(`/admin/escalations/${id}`, boss);
    expect(escalation.body.issue).toMatchObject({ lateArrival });

    await sendSitePhoto(submissionId).expect(201);
    await sendFinding(submissionId).expect(200);

    const { repairs } = (await get("/admin/repairs", boss)).body;
    expect(repairs).toMatchObject([{ id, lateArrival }]);
    const difference =
      Date.parse(repairs[0].lateArrival.takenAt) - takenAt.getTime();
    expect(Math.abs(difference)).toBeLessThan(MINUTE);
    const { issue } = (await get(`/admin/repairs/${id}`, boss)).body;
    expect(issue.submissions).toMatchObject([{ lateArrival }]);
  });

  test("still counts as late", async () => {
    const { id, submissionId } = await addLateRepair();
    await sendSitePhoto(submissionId).expect(201);
    await sendFinding(submissionId).expect(200);

    const approved = await decide(id, "approve", await findVisitId());

    expect(approved.body.issue.submissions).toMatchObject([
      { isOnTime: false },
    ]);
  });

  test("says nothing to an Officer who was not there yet", async () => {
    const { id } = await addLateRepair();
    for (const path of ["/officer/visits", `/officer/issues/${id}/repairs`]) {
      expect((await get(path, patil)).text).not.toMatch(/lateArrival|takenAt"/);
    }
  });

  test("a repair in time has nothing to show", async () => {
    const { id, submissionId } = await addWaitingRepair();
    await sendSitePhoto(submissionId).expect(201);
    await sendFinding(submissionId).expect(200);
    const { repairs } = (await get("/admin/repairs", boss)).body;
    expect(repairs).toMatchObject([{ id, lateArrival: null }]);
  });
});

describe("a finding that arrives later", () => {
  test("from before the request of the Admin does not count", async () => {
    const { id, submissionId } = await addWaitingRepair();
    await sendSitePhoto(submissionId).expect(201);
    await sendFinding(submissionId).expect(200);
    // Kale was there too, and has no signal.
    await sendSitePhoto(submissionId, {}, kale).expect(201);
    const visitId = Math.min(
      ...(await query<{ ID: number }>("SELECT id FROM site_inspections")).map(
        (row) => row.ID,
      ),
    );
    await decide(id, "ask-visit", visitId, "Too dark").expect(200);

    const oldPhoto = await sendSitePhoto(submissionId);
    const oldFinding = await sendFinding(submissionId, {}, kale);
    const claimed = await sendFinding(
      submissionId,
      { revisitId: visitId },
      kale,
    );

    for (const refused of [oldPhoto, oldFinding]) {
      expect(refused.status).toBe(409);
      expect(refused.body.error).toMatchObject({
        code: "ISSUE_CHANGED",
        message: expect.stringMatching(/asked for another visit after/),
      });
    }
    expect(claimed.status).toBe(409);
    expect(claimed.body.error.message).toMatch(/new site photo/);
    const { visits } = (await get("/officer/visits", kale)).body;
    expect(visits).toMatchObject([
      { waitingFor: "VISIT", revisitId: visitId, ownVisit: "NONE" },
    ]);

    const fields = await revisitFields(submissionId);
    expect(fields).toEqual({ revisit_id: visitId });
    await sendSitePhoto(submissionId, { revisit_id: visitId }).expect(201);
    await sendFinding(submissionId, { revisitId: visitId }).expect(200);
    expect((await get("/admin/repairs", boss)).body.repairs).toHaveLength(1);
  });

  test("a visit for the request still counts when a colleague was faster", async () => {
    const { id, submissionId } = await addWaitingRepair();
    await sendSitePhoto(submissionId).expect(201);
    await sendFinding(submissionId).expect(200);
    const revisitId = await findVisitId();
    await decide(id, "ask-visit", revisitId, "Too dark").expect(200);
    await sendSitePhoto(submissionId, { revisit_id: revisitId }).expect(201);
    await sendFinding(submissionId, { revisitId }).expect(200);

    await sendSitePhoto(submissionId, { revisit_id: revisitId }, kale).expect(
      201,
    );
    await sendFinding(submissionId, { revisitId }, kale).expect(200);
  });

  test("for an older submission does not count for the new one", async () => {
    const job = await addWaitingRepair();
    await sendSitePhoto(job.submissionId).expect(201);
    await sendFinding(job.submissionId, { finding: "NOT_REPAIRED" }).expect(
      200,
    );
    await decide(job.id, "reject", await findVisitId(), "Not done").expect(200);
    const sent = await sendRepair(job).expect(201);
    const newer: number = sent.body.job.submissions[1].id;

    const late = await sendSitePhoto(job.submissionId, {}, kale);
    const finding = await sendFinding(job.submissionId, {}, kale);

    for (const refused of [late, finding]) {
      expect([refused.status, refused.body.error.code]).toEqual([
        409,
        "ISSUE_CHANGED",
      ]);
    }
    expect(
      await query("SELECT id FROM site_inspections WHERE submission_id = :id", {
        id: newer,
      }),
    ).toEqual([]);
  });

  test("is saved once when it is sent again", async () => {
    const { submissionId } = await addWaitingRepair();
    await sendSitePhoto(submissionId).expect(201);
    const body = { clientRequestId: randomUUID() };

    const both = await Promise.all([
      sendFinding(submissionId, body),
      sendFinding(submissionId, body),
    ]);

    expect(both.map(({ status }) => status)).toEqual([200, 200]);
    const other = await addWaitingRepair();
    expect((await sendFinding(other.submissionId, body)).status).toBe(409);
  });

  test("a site photo with a wrong clock is stored and flagged once", async () => {
    const { submissionId } = await addWaitingRepair();
    const wrong = timeFields({ takenAt: ago(DAY), clock: ago(DAY) });

    await sendSitePhoto(submissionId, wrong).expect(201);
    await sendSitePhoto(submissionId, wrong).expect(201);

    expect(await flags("TIME_MISMATCH")).toEqual([
      [
        "Site photo of the Officer: The phone's clock was 24 hours behind",
        "open",
      ],
    ]);
  });
});

describe("a support that arrives later", () => {
  const support = (id: number, who = sunil) =>
    post(`/issues/${id}/support`, who);

  async function linkTo(id: number, mainId: number) {
    await post(`/officer/issues/${id}/link-duplicate`, patil)
      .send({ mainIssueId: mainId, reason: "The same pothole" })
      .expect(200);
  }

  test("moves to the main issue after a link", async () => {
    const main = await addIssue();
    const id = await addIssue();
    await linkTo(id, main);

    const sent = await support(id);

    expect(sent.status).toBe(201);
    expect(sent.body).toEqual({ issueId: main, supportCount: 1 });
    expect((await support(id)).status).toBe(200);
    expect(await query("SELECT issue_id FROM issue_supports")).toEqual([
      { ISSUE_ID: main },
    ]);
  });

  test("says that the issue was closed or repaired", async () => {
    const closed = await addIssue();
    await post(`/officer/issues/${closed}/reject`, patil)
      .send({ reason: "NOT_CITY_ROAD" })
      .expect(200);
    const resolved = await addIssue();
    await change("UPDATE issues SET status = 'RESOLVED' WHERE id = :id", {
      id: resolved,
    });
    const linked = await addIssue();
    const main = await addIssue();
    await linkTo(linked, main);
    await change("UPDATE issues SET status = 'RESOLVED' WHERE id = :id", {
      id: main,
    });

    for (const [id, message] of [
      [closed, /has closed/],
      [resolved, /already repaired/],
      [linked, /already repaired/],
    ] as const) {
      const refused = await support(id);
      expect(refused.status).toBe(409);
      expect(refused.body.error).toMatchObject({
        code: "ISSUE_CLOSED",
        message: expect.stringMatching(message),
      });
    }
    expect(await count("issue_supports")).toBe(0);
  });

  test("that was saved before is not refused after the repair", async () => {
    const id = await addIssue();
    await support(id).expect(201);
    await change("UPDATE issues SET status = 'RESOLVED' WHERE id = :id", {
      id,
    });
    expect((await support(id)).status).toBe(200);
  });
});

describe("what a phone keeps for the time without signal", () => {
  test("the open issues around, without what others may not see", async () => {
    const open = await addIssue();
    const ownReport = await addIssue("REPORTED");
    const resolved = await addIssue();
    await change("UPDATE issues SET status = 'RESOLVED' WHERE id = :id", {
      id: resolved,
    });
    const closed = await addIssue();
    await post(`/officer/issues/${closed}/reject`, patil)
      .send({ reason: "NOT_CITY_ROAD" })
      .expect(200);
    const far = await addIssue();
    await change("UPDATE issues SET latitude = 16.9 WHERE id = :id", {
      id: far,
    });
    const around = (who: Account) =>
      get("/issues/around?lat=16.852&lng=74.582", who);

    const forAsha = (await around(asha)).body;
    const forSunil = (await around(sunil)).body;

    expect(forAsha.radiusM).toBe(50);
    expect(forAsha.issues.map(({ id }: { id: number }) => id).sort()).toEqual(
      [open, ownReport].sort(),
    );
    expect(forSunil.issues).toEqual([
      {
        id: open,
        ...PLACE,
        status: "ACKNOWLEDGED",
        isOwn: false,
        createdAt: expect.any(String),
      },
    ]);
    expect((await around(patil)).status).toBe(403);
  });

  test("the outline of the city, without a login", async () => {
    const { body } = await request(app).get("/city").expect(200);
    expect(body.marginM).toBe(500);
    expect(body.outline.length).toBeGreaterThan(10);
  });

  test("an Officer's visit list names the photo of the report", async () => {
    const { id, jobId } = await addWaitingRepair();
    const { visits } = (await get("/officer/visits", kale)).body;
    expect(visits).toMatchObject([
      { id, photoUrl: `/issues/${id}/photo`, revisitId: null },
    ]);
    expect((await get(`/contractor/jobs/${id}`, krishna)).body.job.jobId).toBe(
      jobId,
    );
  });
});

describe("reports", () => {
  const report = (fields: object = {}) =>
    post("/issues", asha)
      .field({
        description: "Deep pothole",
        lat: 16.8524,
        lng: 74.5815,
        client_request_id: randomUUID(),
        ...timeFields({}),
        ...fields,
      })
      .attach("photo", photo, "p.jpg");

  test("a large time gap is flagged, and the report is accepted", async () => {
    await report(timeFields({ takenAt: ago(5 * HOUR) })).expect(201);
    expect(await flags("TIME_MISMATCH")).toEqual([]);

    await report(timeFields({ takenAt: ago(5 * DAY) })).expect(201);

    expect(await flags("TIME_MISMATCH")).toEqual([
      ["It arrived 5 days after it was made", "open"],
    ]);
  });

  test("the hourly limit says how long to wait", async () => {
    for (let sent = 0; sent < config.reports.reportsPerHour; sent++) {
      await report().expect(201);
    }
    await change(
      `UPDATE issue_photos SET created_at = created_at - INTERVAL '50' MINUTE
       WHERE id = (SELECT MIN(id) FROM issue_photos) AND :one = 1`,
      { one: 1 },
    );

    const refused = await report();

    expect(refused.status).toBe(429);
    const seconds = Number(refused.get("Retry-After"));
    expect(seconds).toBeGreaterThan(8 * 60);
    expect(seconds).toBeLessThanOrEqual(10 * 60);
  });
});
