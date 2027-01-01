import { randomUUID } from "node:crypto";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import * as notifications from "../src/db/notifications";
import { insertIssue } from "../src/db/issues";
import { closePool, query, timeBind, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { changeStatus } from "../src/domain/issueStatus";
import {
  addWorkingDays,
  dayInCity,
  previousDay,
  timeInCity,
  type Day,
} from "../src/domain/workingDays";
import {
  progressChecks,
  scheduleProgressChecks,
} from "../src/jobs/progressCheck";
import { runNextJob } from "../src/jobs/runJobs";
import {
  admin,
  citizen,
  createAndLogin,
  login,
  officer,
  PASSWORD,
} from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";

// Every test creates accounts, and hashing their passwords takes time.
jest.setTimeout(30_000);

const PLACE = { latitude: 16.8524, longitude: 74.5815 };
const CAPTURED = "2027-01-04T04:30:00.000Z";
const config = loadTestConfig();
const today = () => dayInCity(new Date());
const everyDay = { weeklyDaysOff: ["SUNDAY" as const], periods: [] };

let app: Express;
let officerToken: string;
let officerUser: User;
let asha: User;
let krishna: User;
let warana: User;
let krishnaToken: string;
let waranaToken: string;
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
  const staff = await createAndLogin(app, officer);
  officerToken = staff.accessToken;
  officerUser = staff.user;
  asha = await createAccount(citizen, "SYSTEM");
  krishna = await addContractor("Krishna Roadworks", "9876543230");
  warana = await addContractor("Warana Infra", "9876543231");
  krishnaToken = (await login(app, krishna.phone)).accessToken;
  waranaToken = (await login(app, warana.phone)).accessToken;
});
afterEach(() => jest.restoreAllMocks());

function addContractor(companyName: string, phone: string) {
  return createAccount(
    {
      role: "CONTRACTOR",
      fullName: "Nitin Jadhav",
      phone,
      password: PASSWORD,
      companyName,
    },
    "SYSTEM",
  );
}

function change(sql: string, binds: Record<string, string | number | Date>) {
  const typed = Object.entries(binds).map(([name, value]) => [
    name,
    value instanceof Date ? timeBind(value) : value,
  ]);
  return withTransaction((connection) =>
    connection.execute(sql, Object.fromEntries(typed)),
  );
}

const workingDay = (count: number) =>
  addWorkingDays(today(), count, "NORMAL", everyDay)!.day;

function get(path: string, token = krishnaToken) {
  return request(app).get(path).auth(token, { type: "bearer" });
}

function post(path: string, token = krishnaToken) {
  return request(app).post(path).auth(token, { type: "bearer" });
}

function act(issueId: number, action: string, body: object) {
  return post(`/officer/issues/${issueId}/${action}`, officerToken).send(body);
}

async function addJob(contractor = krishna, deadline = workingDay(7)) {
  const id = await withTransaction((connection) =>
    insertIssue(connection, {
      reporterId: asha.id,
      status: "ACKNOWLEDGED",
      description: "Deep pothole",
      ...PLACE,
    }),
  );
  await change("UPDATE issues SET priority = 'NORMAL' WHERE id = :id", { id });
  const response = await act(id, "assign", {
    contractorId: contractor.contractorId,
    deadline,
    instructions: "Use hot mix",
  });
  expect(response.status).toBe(201);
  return id;
}

const start = (id: number, token = krishnaToken) =>
  post(`/contractor/jobs/${id}/start`, token);

async function addStartedJob(contractor = krishna) {
  const id = await addJob(contractor);
  const token = contractor === krishna ? krishnaToken : waranaToken;
  expect((await start(id, token)).status).toBe(200);
  return id;
}

function sendProgress(
  id: number,
  fields: Record<string, string> = {},
  token = krishnaToken,
) {
  return post(`/contractor/jobs/${id}/progress`, token)
    .field({
      client_request_id: randomUUID(),
      captured_at: CAPTURED,
      ...fields,
    })
    .attach("photo", photo, "photo.jpg");
}

function sendRepair(
  id: number,
  fields: Record<string, string> = {},
  photos = 1,
  token = krishnaToken,
) {
  const call = post(`/contractor/jobs/${id}/submissions`, token).field({
    client_request_id: randomUUID(),
    ...fields,
  });
  for (let index = 0; index < photos; index++) {
    call.field(
      "captured_at",
      new Date(Date.parse(CAPTURED) + index * 60_000).toISOString(),
    );
    call.attach("photos", photo, "photo.jpg");
  }
  return call;
}

function reassign(id: number, contractor: User) {
  return act(id, "reassign", {
    contractorId: contractor.contractorId,
    deadline: workingDay(7),
    reason: "Machine broke down",
  });
}

async function reject(id: number, reason: string) {
  await change(
    `UPDATE repair_submissions
     SET state = 'REJECTED', decision_reason = :reason, decided_at = SYSTIMESTAMP
     WHERE issue_id = :id`,
    { id, reason },
  );
  await change(
    `INSERT INTO deadline_events (assignment_id, event_type, deadline_on,
                                  pause_cause, created_by, created_at)
     SELECT id, 'RESUMED', DATE '2027-12-01', 'SUBMISSION', assigned_by, SYSTIMESTAMP
     FROM assignments WHERE issue_id = :id AND ended_at IS NULL`,
    { id },
  );
}

const statusOf = async (id: number) =>
  (await query("SELECT status FROM issues WHERE id = :id", { id }))[0];
const count = async (table: string) =>
  (await query(`SELECT id FROM ${table}`)).length;
const notified = async (user: User) =>
  (
    await query<{ EVENT_TYPE: string }>(
      "SELECT event_type FROM notifications WHERE user_id = :id ORDER BY id",
      { id: user.id },
    )
  ).map((row) => row.EVENT_TYPE);
const flags = () =>
  query(
    `SELECT flag_type, reason, cleared_source, clear_reason,
            TO_CHAR(work_date, 'YYYY-MM-DD') AS work_date
     FROM issue_flags ORDER BY id`,
  );
const officerView = async (id: number) =>
  (await get(`/officer/issues/${id}/assignment`, officerToken)).body.issue;

test("only contractors may use the job endpoints", async () => {
  const id = await addJob();
  const supervisor = await createAndLogin(app, admin);
  const tokens = [
    officerToken,
    supervisor.accessToken,
    (await login(app, asha.phone)).accessToken,
  ];

  for (const [method, path] of [
    ["get", "/contractor/jobs"],
    ["get", `/contractor/jobs/${id}`],
    ["get", `/contractor/jobs/${id}/photo`],
    ["post", `/contractor/jobs/${id}/start`],
    ["post", `/contractor/jobs/${id}/progress`],
    ["post", `/contractor/jobs/${id}/submissions`],
  ] as const) {
    expect((await request(app)[method](path)).status).toBe(401);
    for (const token of tokens) {
      const call = request(app)[method](path);
      expect((await call.auth(token, { type: "bearer" })).status).toBe(403);
    }
  }
});

describe("my jobs", () => {
  test("are only those of the own company, by deadline", async () => {
    const later = await addJob(krishna, workingDay(9));
    const sooner = await addJob(krishna, workingDay(3));
    const other = await addJob(warana);

    const { jobs } = (await get("/contractor/jobs")).body;

    expect(jobs).toMatchObject([
      {
        issueId: sooner,
        priority: "NORMAL",
        priorityName: "Normal",
        description: "Deep pothole",
        instructions: "Use hot mix",
        ...PLACE,
        deadline: workingDay(3),
        remainingDays: 3,
        isMultiDay: false,
        startedAt: null,
      },
      { issueId: later },
    ]);
    const { job } = (await get(`/contractor/jobs/${sooner}`)).body;
    expect(job).toEqual(jobs[0]);
    for (const path of [other, `${other}/photo`, `${other}/thumbnail`, 99999]) {
      expect((await get(`/contractor/jobs/${path}`)).status).toBe(404);
    }
  });

  test("say nothing about the citizens", async () => {
    await addJob();

    const text = JSON.stringify((await get("/contractor/jobs")).body);

    expect(text).not.toMatch(/reporterId|support|Asha/i);
    expect(text).not.toContain(citizen.phone);
  });
});

describe("starting work", () => {
  test("sets IN_PROGRESS and tells the Officer and the citizen", async () => {
    const id = await addJob();

    const response = await start(id);

    expect(response.status).toBe(200);
    expect(response.body.job).toMatchObject({
      status: "IN_PROGRESS",
      startedAt: expect.any(String),
      isMultiDay: true,
    });
    expect(await notified(officerUser)).toEqual(["WORK_STARTED"]);
    expect(await notified(asha)).toEqual(["WORK_STARTED"]);
  });

  test("twice is harmless, also at the same moment", async () => {
    const id = await addJob();

    const both = await Promise.all([start(id), start(id)]);
    const { startedAt } = both[0].body.job;
    const again = await start(id);

    expect([...both, again].map(({ status }) => status)).toEqual([
      200, 200, 200,
    ]);
    expect(again.body.job.startedAt).toBe(startedAt);
    expect(await notified(asha)).toEqual(["WORK_STARTED"]);
    expect(await count("issue_status_history")).toBe(1);
  });

  test("another contractor cannot start the job", async () => {
    const id = await addJob();

    expect((await start(id, waranaToken)).status).toBe(404);

    expect(await statusOf(id)).toEqual({ STATUS: "ACKNOWLEDGED" });
    expect(await notified(asha)).toEqual([]);
  });

  test("after reassigning, the new contractor starts without a new status", async () => {
    const id = await addStartedJob();
    await reassign(id, warana);
    expect(
      (await get(`/contractor/jobs/${id}`, waranaToken)).body.job,
    ).toMatchObject({ status: "IN_PROGRESS", startedAt: null });
    expect((await sendProgress(id, {}, waranaToken)).status).toBe(409);
    expect((await start(id)).status).toBe(404);

    expect((await start(id, waranaToken)).body.job.startedAt).toEqual(
      expect.any(String),
    );
    expect((await start(id, waranaToken)).status).toBe(200);

    expect(await notified(asha)).toEqual(["WORK_STARTED"]);
    expect(await notified(officerUser)).toEqual([
      "WORK_STARTED",
      "WORK_STARTED",
    ]);
    expect(await count("issue_status_history")).toBe(1);
    expect(
      await query(
        "SELECT actor_id, new_value FROM audit_log WHERE action = 'WORK_STARTED'",
      ),
    ).toEqual([{ ACTOR_ID: warana.id, NEW_VALUE: "Warana Infra" }]);
  });
});

describe("progress photos", () => {
  test("never move the status and never count as a repair", async () => {
    const id = await addStartedJob();

    const response = await sendProgress(id, {
      note: " Old layer removed ",
      device_lat: String(PLACE.latitude),
      device_lng: String(PLACE.longitude),
      device_accuracy_m: "8",
    });

    expect(response.status).toBe(201);
    const { job } = response.body;
    expect(job).toMatchObject({
      status: "IN_PROGRESS",
      isPaused: false,
      hasPhotoToday: true,
      submissions: [],
      progressUpdates: [
        {
          workDate: today(),
          note: "Old layer removed",
          photos: [{ capturedAt: CAPTURED }],
        },
      ],
    });
    expect(await count("repair_submissions")).toBe(0);
    expect(await count("issue_status_history")).toBe(1);
    expect(await flags()).toEqual([]);
    const [sent] = job.progressUpdates[0].photos;
    for (const path of [sent.photoUrl, sent.thumbnailUrl]) {
      expect((await get(path)).status).toBe(200);
      expect((await get(path, waranaToken)).status).toBe(404);
    }
    expect((await get(sent.photoUrl)).body).toEqual(photo);
  });

  test("a far location only raises a flag on the update", async () => {
    const id = await addStartedJob();

    const far = {
      device_lat: String(PLACE.latitude + 0.01),
      device_lng: String(PLACE.longitude),
      device_accuracy_m: "10",
    };
    expect((await sendProgress(id, far)).status).toBe(201);
    const second = await sendProgress(id, far);

    expect(second.status).toBe(201);
    expect(JSON.stringify(second.body)).not.toMatch(/MISMATCH|chosen place/);
    const raised = await query(
      `SELECT f.flag_type, f.reason, u.assignment_id
       FROM issue_flags f JOIN progress_updates u ON u.id = f.progress_update_id`,
    );
    expect(raised).toHaveLength(2);
    expect(raised[0]).toMatchObject({
      FLAG_TYPE: "LOCATION_MISMATCH",
      REASON: expect.stringMatching(/^Progress photo: The phone was 1112 m/),
    });
  });

  test("the Officer sees the times and that the location is missing", async () => {
    const id = await addStartedJob();
    await sendProgress(id, { device_time: "2027-01-04T04:31:00Z" });

    const { job } = await officerView(id);

    expect(await flags()).toEqual([]);
    expect(job.progressUpdates).toMatchObject([
      {
        isLocationMissing: true,
        photos: [
          {
            capturedAt: CAPTURED,
            deviceTime: "2027-01-04T04:31:00.000Z",
            latitude: null,
          },
        ],
      },
    ]);
    const [sent] = job.progressUpdates[0].photos;
    expect(sent.receivedAt).not.toBe(sent.capturedAt);
    expect(dayInCity(new Date(sent.receivedAt))).toBe(today());
    expect((await get(sent.photoUrl, officerToken)).status).toBe(200);
    expect((await get(sent.thumbnailUrl, officerToken)).status).toBe(200);
  });

  test("a retry is saved once", async () => {
    const id = await addStartedJob();
    const fields = { client_request_id: randomUUID() };

    const both = await Promise.all([
      sendProgress(id, fields),
      sendProgress(id, fields),
    ]);

    expect(both.map(({ status }) => status).sort()).toEqual([200, 201]);
    expect(await count("progress_updates")).toBe(1);
    expect((await sendRepair(id, fields)).status).toBe(409);
    const other = await addStartedJob();
    expect((await sendProgress(other, fields)).status).toBe(409);
  });

  test("invalid input and jobs that have not started are refused", async () => {
    const fresh = await addJob();
    expect((await sendProgress(fresh)).status).toBe(409);
    const id = await addStartedJob();
    expect((await sendProgress(id, {}, waranaToken)).status).toBe(404);
    for (const fields of [
      { captured_at: "" },
      { client_request_id: "1" },
      { device_lat: "16.8" },
      { note: "a".repeat(1001) },
      { status: "RESOLVED" },
    ]) {
      expect((await sendProgress(id, fields as never)).status).toBe(400);
    }
    const noPhoto = await post(`/contractor/jobs/${id}/progress`).field({
      client_request_id: randomUUID(),
      captured_at: CAPTURED,
    });
    expect(noPhoto.status).toBe(400);
    const text = await post(`/contractor/jobs/${id}/progress`)
      .field({ client_request_id: randomUUID(), captured_at: CAPTURED })
      .attach("photo", Buffer.from("not a photo"), "photo.jpg");
    expect(text.status).toBe(400);
    expect(await count("progress_updates")).toBe(0);
  });
});

describe("repair submissions", () => {
  test("pause the clock, tell the Officer and keep the status", async () => {
    const id = await addStartedJob();

    const response = await sendRepair(id, { note: "Two layers" }, 2);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      maxRepairPhotos: 3,
      job: {
        status: "IN_PROGRESS",
        isPaused: true,
        pausedBy: ["SUBMISSION"],
        submissions: [
          {
            state: "SUBMITTED",
            note: "Two layers",
            photos: [
              { capturedAt: CAPTURED },
              { capturedAt: "2027-01-04T04:31:00.000Z" },
            ],
          },
        ],
      },
    });
    expect(await notified(officerUser)).toEqual([
      "WORK_STARTED",
      "REPAIR_SUBMITTED",
    ]);
    const { job } = await officerView(id);
    expect(job.pausedBy).toEqual(["SUBMISSION"]);
    // The Officer visits the place before seeing what was sent.
    expect(job.submissions).toEqual([
      {
        id: expect.any(Number),
        state: "SUBMITTED",
        receivedAt: expect.any(String),
        isHidden: true,
      },
    ]);
  });

  test("while one waits, nothing else changes the job", async () => {
    const id = await addStartedJob();
    await sendRepair(id);

    expect((await sendRepair(id)).status).toBe(409);
    expect((await sendProgress(id)).status).toBe(409);
    const reason = "Test";
    for (const [action, body] of [
      ["deadline/pause", { reason }],
      ["deadline/resume", { reason }],
      ["deadline", { deadline: workingDay(9), reason }],
    ] as const) {
      expect((await act(id, action, body)).status).toBe(409);
    }
    expect((await reassign(id, warana)).status).toBe(409);
    expect(await count("deadline_events")).toBe(2);
  });

  test("keep a pause of the Officer", async () => {
    const id = await addStartedJob();
    await act(id, "deadline/pause", { reason: "Water pipe" });

    const { job } = (await sendRepair(id)).body;
    expect(job.pausedBy).toEqual(["OFFICER", "SUBMISSION"]);

    await reject(id, "The edge is loose");
    expect((await get(`/contractor/jobs/${id}`)).body.job).toMatchObject({
      isPaused: true,
      pausedBy: ["OFFICER"],
    });
    const resumed = await act(id, "deadline/resume", { reason: "Pipe fixed" });
    expect(resumed.body.issue.job.isPaused).toBe(false);
  });

  test("after a rejection, the contractor sees the reason and sends another", async () => {
    const id = await addStartedJob();
    await sendRepair(id);
    await reject(id, "The edge is loose");

    const { job } = (await get(`/contractor/jobs/${id}`)).body;
    expect(job.submissions).toMatchObject([
      { state: "REJECTED", decisionReason: "The edge is loose" },
    ]);
    expect((await sendRepair(id)).body.job.submissions).toMatchObject([
      { state: "REJECTED" },
      { state: "SUBMITTED" },
    ]);
  });

  test("a retry is saved once", async () => {
    const id = await addStartedJob();
    const fields = { client_request_id: randomUUID() };

    const both = await Promise.all([
      sendRepair(id, fields),
      sendRepair(id, fields),
    ]);

    expect(both.map(({ status }) => status).sort()).toEqual([200, 201]);
    expect((await sendRepair(id, fields)).status).toBe(200);
    expect(await count("repair_submissions")).toBe(1);
    expect(await count("deadline_events")).toBe(2);
    expect(
      (await notified(officerUser)).filter(
        (type) => type === "REPAIR_SUBMITTED",
      ),
    ).toHaveLength(1);
  });

  test("of two different ones at once, only one is saved", async () => {
    const id = await addStartedJob();

    const both = await Promise.all([sendRepair(id), sendRepair(id)]);

    expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await count("repair_submissions")).toBe(1);
  });

  test("need one photo or more, each with its time", async () => {
    const id = await addStartedJob();

    expect((await sendRepair(id, {}, 0)).status).toBe(400);
    expect((await sendRepair(id, {}, 4)).status).toBe(400);
    const times = await sendRepair(id).field("captured_at", CAPTURED);
    expect(times.status).toBe(400);
    expect((await sendRepair(await addJob())).status).toBe(409);
    expect((await sendRepair(id, {}, 1, waranaToken)).status).toBe(404);
    expect(await count("repair_submissions")).toBe(0);
  });

  test("save nothing if the notification fails", async () => {
    const id = await addStartedJob();
    jest.spyOn(console, "error").mockImplementation();
    jest
      .spyOn(notifications, "insertNotification")
      .mockRejectedValue(new Error("no space"));

    expect((await sendRepair(id)).status).toBe(500);

    expect(await count("repair_submissions")).toBe(0);
    expect(await count("deadline_events")).toBe(1);
    expect(await count("issue_photos")).toBe(0);
  });
});

test("after reassigning, each contractor has only the own evidence", async () => {
  const id = await addStartedJob();
  const first = (await sendProgress(id, { note: "Old layer removed" })).body
    .job;
  await sendRepair(id);
  await reject(id, "The edge is loose");
  await reassign(id, warana);
  await start(id, waranaToken);

  const { job } = (await get(`/contractor/jobs/${id}`, waranaToken)).body;

  expect(job).toMatchObject({ progressUpdates: [], submissions: [] });
  expect(JSON.stringify(job)).not.toMatch(/loose|Old layer|Krishna/);
  const { photoUrl } = first.progressUpdates[0].photos[0];
  expect((await get(photoUrl, waranaToken)).status).toBe(404);
  expect((await get(photoUrl)).status).toBe(404);

  await sendProgress(id, { note: "New start" }, waranaToken);
  expect(await officerView(id)).toMatchObject({
    job: { progressUpdates: [{ note: "New start" }], submissions: [] },
    earlierJobs: [
      {
        progressUpdates: [{ note: "Old layer removed" }],
        submissions: [{ decisionReason: "The edge is loose" }],
      },
    ],
  });
});

test("a contractor has no way to resolve an issue", async () => {
  const id = await addStartedJob();
  await sendRepair(id);

  await expect(
    withTransaction((connection) =>
      changeStatus(connection, krishna, id, "RESOLVED"),
    ),
  ).rejects.toThrow("Your role may not set an issue to RESOLVED.");
  await start(id);
  await sendProgress(id, { status: "RESOLVED" });
  await sendRepair(id, { status: "RESOLVED" });
  for (const base of [
    `/contractor/jobs/${id}`,
    `/officer/issues/${id}`,
    `/issues/${id}`,
    `/admin/issues/${id}`,
  ]) {
    for (const action of ["", "/resolve", "/status", "/approve", "/accept"]) {
      for (const method of ["post", "put", "patch"] as const) {
        const call = request(app)[method](`${base}${action}`);
        const response = await call
          .auth(krishnaToken, { type: "bearer" })
          .send({ status: "RESOLVED" });
        expect([403, 404]).toContain(response.status);
      }
    }
  }
  expect(await statusOf(id)).toEqual({ STATUS: "IN_PROGRESS" });
});

describe("the evening check", () => {
  // Friday 15 January 2027 is the day of the start.
  const at = (day: Day, hour = 20) => timeInCity(day, hour);
  const handlers = progressChecks(20, config.deadlines);

  async function startOn(day: Day, id: number, deadline = "2027-01-29") {
    await change(
      "UPDATE assignments SET started_at = :time WHERE issue_id = :id",
      { id, time: at(day, 9) },
    );
    await change(
      `UPDATE deadline_events
       SET created_at = :time, deadline_on = TO_DATE(:deadline, 'YYYY-MM-DD')`,
      { time: at(day, 8), deadline },
    );
  }

  async function checkUntil(day: Day, hour = 20) {
    jest.spyOn(console, "log").mockImplementation();
    await scheduleProgressChecks(at(day, hour), 20, 3);
    while (await runNextJob(handlers));
  }

  const missedDays = async () =>
    (await flags()).map((flag) => (flag as { WORK_DATE: Day }).WORK_DATE);

  test("alerts the Officer once, without any penalty", async () => {
    const id = await addStartedJob();
    await startOn("2027-01-15", id);

    await checkUntil("2027-01-18", 19);
    expect(await missedDays()).toEqual([]);
    await checkUntil("2027-01-18");
    await checkUntil("2027-01-18", 22);

    expect(await flags()).toEqual([
      {
        FLAG_TYPE: "MISSED_PROGRESS",
        REASON: "No progress photo from Krishna Roadworks on 2027-01-18",
        CLEARED_SOURCE: null,
        CLEAR_REASON: null,
        WORK_DATE: "2027-01-18",
      },
    ]);
    expect(await notified(officerUser)).toEqual([
      "WORK_STARTED",
      "MISSED_PROGRESS",
    ]);
    expect(await notified(krishna)).toEqual(["JOB_ASSIGNED"]);
    expect(await statusOf(id)).toEqual({ STATUS: "IN_PROGRESS" });
  });

  test("checks each missed day after an outage", async () => {
    const id = await addStartedJob();
    await startOn("2027-01-15", id);
    await checkUntil("2027-01-15");
    await change(
      `INSERT INTO progress_updates (assignment_id, work_date,
                                     is_location_missing, created_by, created_at)
       SELECT id, DATE '2027-01-19', 1, assigned_by, SYSTIMESTAMP
       FROM assignments WHERE issue_id = :id`,
      { id },
    );

    // Sunday 17 is a day off, and on the 21st it is not evening yet.
    await checkUntil("2027-01-21", 9);

    expect(await missedDays()).toEqual([
      "2027-01-16",
      "2027-01-18",
      "2027-01-20",
    ]);
  });

  test("counts a job that ended later that evening", async () => {
    const id = await addStartedJob();
    await startOn("2027-01-15", id);
    await checkUntil("2027-01-15");
    await change(
      `UPDATE assignments SET ended_at = :time, end_reason = 'Test'
       WHERE issue_id = :id`,
      { id, time: at("2027-01-18", 22) },
    );

    await checkUntil("2027-01-19");

    expect(await missedDays()).toEqual(["2027-01-16", "2027-01-18"]);
  });

  test("includes jobs that were started late", async () => {
    const id = await addStartedJob();
    await startOn("2027-01-18", id, "2027-01-11");
    await checkUntil("2027-01-18");
    await checkUntil("2027-01-20");

    expect(await missedDays()).toEqual(["2027-01-20"]);
  });

  test("a repair sent that day counts, and a waiting one stops the check", async () => {
    const id = await addStartedJob();
    await startOn("2027-01-15", id);
    await sendRepair(id);
    await change(
      `UPDATE repair_submissions SET work_date = DATE '2027-01-18'
       WHERE issue_id = :id`,
      { id },
    );
    await change(
      "UPDATE deadline_events SET created_at = :time WHERE event_type = 'PAUSED'",
      { time: at("2027-01-18", 21) },
    );
    await checkUntil("2027-01-18");
    await checkUntil("2027-01-19");

    expect(await missedDays()).toEqual([]);
  });

  test("two workers add each day once", async () => {
    const schedule = () => scheduleProgressChecks(at("2027-01-18"), 20, 3);

    await Promise.all([schedule(), schedule()]);

    expect(await query("SELECT entity_id, dedupe_key FROM jobs")).toEqual([
      { ENTITY_ID: 20270118, DEDUPE_KEY: "CHECK_PROGRESS:20270118" },
    ]);
  });

  test.each([
    ["a progress photo", sendProgress],
    ["a repair", sendRepair],
  ])("%s later that day closes the alert", async (_name, send) => {
    const id = await addStartedJob();
    const raise = (day: Day) =>
      change(
        `INSERT INTO issue_flags (issue_id, assignment_id, flag_type,
                                  raised_source, reason, work_date, created_at)
         SELECT issue_id, id, 'MISSED_PROGRESS', 'SYSTEM', 'No photo',
                TO_DATE(:day, 'YYYY-MM-DD'), SYSTIMESTAMP
         FROM assignments WHERE issue_id = :id`,
        { id, day },
      );
    await raise(previousDay(today()));
    await raise(today());

    expect((await send(id)).status).toBe(201);

    expect(await flags()).toMatchObject([
      { CLEARED_SOURCE: null },
      {
        WORK_DATE: today(),
        CLEARED_SOURCE: "SYSTEM",
        CLEAR_REASON: "The photo arrived later the same day",
      },
    ]);
    expect(
      await query(
        "SELECT actor_role, reason FROM audit_log WHERE action = 'FLAG_CLEARED'",
      ),
    ).toEqual([
      { ACTOR_ROLE: "SYSTEM", REASON: "The photo arrived later the same day" },
    ]);
  });
});
