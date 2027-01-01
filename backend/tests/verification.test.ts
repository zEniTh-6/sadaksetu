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
import {
  addWorkingDays,
  dayInCity,
  previousDay,
  timeInCity,
  type Day,
} from "../src/domain/workingDays";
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
const HERE = { device_lat: "16.8524", device_lng: "74.5815" };
const FAR = { device_lat: "16.8624", device_lng: "74.5815" };
const CAPTURED = "2027-01-04T04:30:00.000Z";
const config = loadTestConfig();
const everyDay = { weeklyDaysOff: ["SUNDAY" as const], periods: [] };
const today = () => dayInCity(new Date());

let app: Express;
let patil: { user: User; accessToken: string };
let kale: { user: User; accessToken: string };
let boss: { user: User; accessToken: string };
let asha: User;
let krishna: User;
let krishnaToken: string;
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
  patil = await createAndLogin(app, officer);
  kale = await createAndLogin(app, {
    ...officer,
    fullName: "Ravi Kale",
    phone: "9876543240",
  });
  boss = await createAndLogin(app, admin);
  asha = await createAccount(citizen, "SYSTEM");
  krishna = await createAccount(
    {
      role: "CONTRACTOR",
      fullName: "Nitin Jadhav",
      phone: "9876543230",
      password: PASSWORD,
      companyName: "Krishna Roadworks",
    },
    "SYSTEM",
  );
  krishnaToken = (await login(app, krishna.phone)).accessToken;
});
afterEach(() => jest.restoreAllMocks());

const get = (path: string, token = patil.accessToken) =>
  request(app).get(path).auth(token, { type: "bearer" });
const post = (path: string, token = patil.accessToken) =>
  request(app).post(path).auth(token, { type: "bearer" });

function change(sql: string, binds: Record<string, string | number | Date>) {
  const typed = Object.entries(binds).map(([name, value]) => [
    name,
    value instanceof Date ? timeBind(value) : value,
  ]);
  return withTransaction((connection) =>
    connection.execute(sql, Object.fromEntries(typed)),
  );
}

const workingDay = (count: number, from = today()) =>
  addWorkingDays(from, count, "NORMAL", everyDay)!.day;

async function addStartedJob(priority = "NORMAL", deadline = workingDay(7)) {
  const id = await withTransaction((connection) =>
    insertIssue(connection, {
      reporterId: asha.id,
      status: "ACKNOWLEDGED",
      description: "Deep pothole",
      ...PLACE,
    }),
  );
  await change("UPDATE issues SET priority = :priority WHERE id = :id", {
    id,
    priority,
  });
  const assigned = await post(`/officer/issues/${id}/assign`).send({
    contractorId: krishna.contractorId,
    deadline,
  });
  expect(assigned.status).toBe(201);
  const started = await post(`/contractor/jobs/${id}/start`, krishnaToken);
  expect(started.status).toBe(200);
  return id;
}

async function submitRepair(
  id: number,
  fields: Record<string, string> = {},
): Promise<number> {
  const response = await post(
    `/contractor/jobs/${id}/submissions`,
    krishnaToken,
  )
    .field({
      client_request_id: randomUUID(),
      captured_at: CAPTURED,
      note: "Hot mix, two layers",
      ...fields,
    })
    .attach("photos", photo, "photo.jpg");
  expect(response.status).toBe(201);
  return response.body.job.submissions.at(-1).id;
}

async function addWaitingRepair(fields?: Record<string, string>) {
  const issueId = await addStartedJob();
  return { issueId, submissionId: await submitRepair(issueId, fields) };
}

function sendSitePhoto(
  submissionId: number,
  fields: Record<string, string> = HERE,
  token = patil.accessToken,
) {
  return post(`/officer/submissions/${submissionId}/photos`, token)
    .field({
      client_request_id: randomUUID(),
      captured_at: CAPTURED,
      ...fields,
    })
    .attach("photo", photo, "photo.jpg");
}

// The visits of the submission that is waiting.
const visitsIn = (body: { issue: { submissions: { visits: Visit[] }[] } }) =>
  body.issue.submissions.at(-1)!.visits;
interface Visit {
  id: number;
  isOwn: boolean;
  finishedAt: string | null;
}

function sendFinding(
  visitId: number,
  finding: string,
  more: object = {},
  token = patil.accessToken,
) {
  return post(`/officer/visits/${visitId}/finding`, token).send({
    finding,
    lengthM: 2.4,
    widthM: 1.2,
    notes: "Edges are sealed",
    ...more,
  });
}

async function visitSite(
  submissionId: number,
  finding = "REPAIRED",
  {
    place = HERE as Record<string, string>,
    token = patil.accessToken,
    more = {},
  } = {},
) {
  const sent = await sendSitePhoto(submissionId, place, token);
  expect(sent.status).toBe(201);
  const visit = visitsIn(sent.body).find(
    ({ isOwn, finishedAt }) => isOwn && !finishedAt,
  )!;
  const saved = await sendFinding(visit.id, finding, more, token);
  expect(saved.status).toBe(200);
  return visit.id;
}

const decide = (
  submissionId: number,
  action: "approve" | "reject",
  body: object = {},
  token = patil.accessToken,
) => post(`/officer/submissions/${submissionId}/${action}`, token).send(body);

const repairs = (issueId: number, token = patil.accessToken) =>
  get(`/officer/issues/${issueId}/repairs`, token);

const statusOf = async (id: number) =>
  (
    await query<{ STATUS: string }>(
      "SELECT status FROM issues WHERE id = :id",
      { id },
    )
  )[0].STATUS;

const notified = async (user: User) =>
  (
    await query<{ EVENT_TYPE: string }>(
      "SELECT event_type FROM notifications WHERE user_id = :id ORDER BY id",
      { id: user.id },
    )
  ).map((row) => row.EVENT_TYPE);

const audited = (action: string) =>
  query<{ REASON: string | null; NEW_VALUE: string | null }>(
    "SELECT reason, new_value FROM audit_log WHERE action = :action ORDER BY id",
    { action },
  );

// Moves everything that happened so far back in time.
async function moveBack(issueId: number, started: Date, sent: Date) {
  await change(
    `UPDATE deadline_events SET created_at = :time
     WHERE event_type = 'STARTED' AND assignment_id IN
       (SELECT id FROM assignments WHERE issue_id = :id)`,
    { id: issueId, time: started },
  );
  await change(
    `UPDATE deadline_events SET created_at = :time
     WHERE event_type = 'PAUSED' AND assignment_id IN
       (SELECT id FROM assignments WHERE issue_id = :id)`,
    { id: issueId, time: sent },
  );
  await change(
    `UPDATE issue_photos SET received_at = :time
     WHERE issue_id = :id AND kind = 'REPAIR'`,
    { id: issueId, time: sent },
  );
}

const setDeadline = (issueId: number, deadline: Day) =>
  change(
    `UPDATE deadline_events SET deadline_on = TO_DATE(:deadline, 'YYYY-MM-DD')
     WHERE assignment_id IN (SELECT id FROM assignments WHERE issue_id = :id)`,
    { id: issueId, deadline },
  );

function daysAgo(count: number): Day {
  let day = today();
  for (let index = 0; index < count; index++) {
    day = previousDay(day);
  }
  return day;
}

const job = async (issueId: number) =>
  (
    await query<{ IS_ON_TIME: number; COMPLETED_AT: Date; ENDED_AT: Date }>(
      `SELECT is_on_time, completed_at, ended_at FROM assignments
       WHERE issue_id = :id`,
      { id: issueId },
    )
  )[0];

test("only Officers may check repairs", async () => {
  const { issueId, submissionId } = await addWaitingRepair();
  const ashaToken = (await login(app, asha.phone)).accessToken;

  for (const [method, path] of [
    ["get", "/officer/visits"],
    ["get", `/officer/issues/${issueId}/repairs`],
    ["post", `/officer/submissions/${submissionId}/photos`],
    ["post", "/officer/visits/1/finding"],
    ["post", `/officer/submissions/${submissionId}/approve`],
    ["post", `/officer/submissions/${submissionId}/reject`],
  ] as const) {
    expect((await request(app)[method](path)).status).toBe(401);
    for (const token of [ashaToken, krishnaToken, boss.accessToken]) {
      const call = request(app)[method](path);
      expect((await call.auth(token, { type: "bearer" })).status).toBe(403);
    }
  }
  expect(await statusOf(issueId)).toBe("IN_PROGRESS");
});

describe("the visits of today", () => {
  test("are sorted by priority and then deadline", async () => {
    const normal = await addStartedJob("NORMAL", workingDay(3));
    const highLater = await addStartedJob("HIGH", workingDay(5));
    const highSoon = await addStartedJob("HIGH", workingDay(4));
    const notSubmitted = await addStartedJob("HIGH", workingDay(1));
    for (const id of [normal, highLater, highSoon]) {
      await submitRepair(id);
    }

    const { visits } = (await get("/officer/visits")).body;

    expect(visits.map(({ id }: { id: number }) => id)).toEqual([
      highSoon,
      highLater,
      normal,
    ]);
    expect(visits[0]).toMatchObject({
      priorityName: "High",
      deadline: workingDay(4),
      ownVisit: "NONE",
      submittedAt: expect.any(String),
    });
    expect(JSON.stringify(visits)).not.toMatch(/Hot mix|Krishna/);
    expect((await repairs(notSubmitted)).status).toBe(404);
  });

  test("say how far the own visit is", async () => {
    const { submissionId } = await addWaitingRepair();
    const own = async (token?: string) =>
      (await get("/officer/visits", token)).body.visits[0].ownVisit;

    const sent = await sendSitePhoto(submissionId);
    expect(await own()).toBe("STARTED");
    await sendFinding(visitsIn(sent.body)[0].id, "REPAIRED");

    expect(await own()).toBe("FINISHED");
    expect(await own(kale.accessToken)).toBe("NONE");
  });
});

describe("before the own site photo", () => {
  test("only the time of the submission is shown, at every address", async () => {
    const { issueId, submissionId } = await addWaitingRepair(FAR);
    await visitSite(submissionId, "NOT_REPAIRED", { token: kale.accessToken });
    const seen = (await repairs(issueId, kale.accessToken)).body.issue;
    const photos = [
      ...seen.submissions[0].photos,
      ...seen.submissions[0].visits[0].photos,
    ];
    expect(photos).toHaveLength(2);

    const { issue } = (await repairs(issueId)).body;
    expect(issue.submissions).toEqual([
      {
        id: submissionId,
        state: "SUBMITTED",
        receivedAt: expect.any(String),
        isHidden: true,
      },
    ]);
    for (const path of [
      `/officer/issues/${issueId}/repairs`,
      `/officer/issues/${issueId}/assignment`,
      `/officer/issues/${issueId}`,
      `/issues/${issueId}`,
      "/officer/visits",
      "/me/notifications",
    ]) {
      const { status, text } = await get(path);
      expect(status).toBe(200);
      expect(text).not.toMatch(
        /Hot mix|LOCATION_MISMATCH|REPAIR_MISMATCH|1112 m|Edges/,
      );
    }
    for (const { photoUrl, thumbnailUrl } of photos) {
      expect((await get(photoUrl)).status).toBe(403);
      expect((await get(thumbnailUrl)).status).toBe(403);
    }
    const [{ ID }] = await query<{ ID: number }>(
      "SELECT MIN(id) AS id FROM issue_flags",
    );
    for (const action of ["clear", "confirm"]) {
      const path = `/officer/issues/${issueId}/flags/${ID}/${action}`;
      expect((await post(path).send({ reason: "Fine" })).status).toBe(404);
    }
  });

  test("the photo opens everything, for this Officer and this repair", async () => {
    const { issueId, submissionId } = await addWaitingRepair(FAR);

    const response = await sendSitePhoto(submissionId);

    expect(response.status).toBe(201);
    const [submission] = response.body.issue.submissions;
    expect(submission).toMatchObject({
      isHidden: false,
      note: "Hot mix, two layers",
      contractor: "Krishna Roadworks",
      flags: [{ type: "LOCATION_MISMATCH" }],
      photos: [{ distanceM: 1112, capturedAt: CAPTURED }],
      visits: [{ finding: null, photos: [{ distanceM: 0 }] }],
    });
    const { photoUrl, thumbnailUrl } = submission.photos[0];
    expect((await get(photoUrl)).status).toBe(200);
    expect((await get(thumbnailUrl)).status).toBe(200);
    expect((await get(photoUrl, kale.accessToken)).status).toBe(403);

    await sendFinding(submission.visits[0].id, "NOT_REPAIRED");
    await decide(submissionId, "reject", { reason: "Nothing was done" });
    expect((await get(photoUrl, kale.accessToken)).status).toBe(200);
    await submitRepair(issueId);
    const again = (await repairs(issueId)).body.issue.submissions;
    expect(again).toMatchObject([{ isHidden: false }, { isHidden: true }]);
  });
});

describe("site photos and findings", () => {
  test("a retry is saved once", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    const other = await addWaitingRepair();
    const fields = { ...HERE, client_request_id: randomUUID() };

    const both = await Promise.all([
      sendSitePhoto(submissionId, fields),
      sendSitePhoto(submissionId, fields),
    ]);

    expect(both.map(({ status }) => status).sort()).toEqual([200, 201]);
    const visits = visitsIn((await repairs(issueId)).body);
    expect(visits).toMatchObject([{ photos: [{}] }]);
    expect((await sendSitePhoto(other.submissionId, fields)).status).toBe(409);
    await sendFinding(visits[0].id, "REPAIRED");
    expect((await sendFinding(visits[0].id, "REPAIRED")).status).toBe(200);
    const changed = await sendFinding(visits[0].id, "NOT_REPAIRED");
    expect(changed.status).toBe(409);
    expect(await audited("FINDING_SAVED")).toHaveLength(1);
  });

  test("a visit has a limited number of photos", async () => {
    const { submissionId } = await addWaitingRepair();

    const statuses = [];
    for (let index = 0; index < 3; index++) {
      statuses.push((await sendSitePhoto(submissionId)).status);
    }

    expect(statuses).toEqual([201, 201, 409]);
  });

  test("invalid input is refused", async () => {
    const { submissionId } = await addWaitingRepair();
    const noTime = post(`/officer/submissions/${submissionId}/photos`)
      .field({ client_request_id: randomUUID() })
      .attach("photo", photo, "photo.jpg");
    expect((await noTime).status).toBe(400);
    const noImage = post(`/officer/submissions/${submissionId}/photos`)
      .field({ client_request_id: randomUUID(), captured_at: CAPTURED })
      .attach("photo", Buffer.from("text"), "photo.jpg");
    expect((await noImage).status).toBe(400);
    expect((await sendSitePhoto(99999)).status).toBe(404);

    const sent = await sendSitePhoto(submissionId);
    const { id } = visitsIn(sent.body)[0];
    for (const [finding, more] of [
      ["GONE", {}],
      ["REPAIRED", { lengthM: undefined }],
      ["PARTLY_REPAIRED", { widthM: 0 }],
      ["NOT_REPAIRED", { widthM: undefined }],
    ] as const) {
      expect((await sendFinding(id, finding, more)).status).toBe(400);
    }
    expect(
      (await sendFinding(id, "REPAIRED", {}, kale.accessToken)).status,
    ).toBe(404);
    const noSize = { lengthM: undefined, widthM: undefined };
    expect((await sendFinding(id, "NOT_REPAIRED", noSize)).status).toBe(200);
  });

  test("a different finding needs a reason, and both are kept", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await visitSite(submissionId, "REPAIRED");
    const sent = await sendSitePhoto(submissionId, HERE, kale.accessToken);
    const { id } = visitsIn(sent.body).find(({ isOwn }) => isOwn)!;

    const without = await sendFinding(
      id,
      "PARTLY_REPAIRED",
      {},
      kale.accessToken,
    );
    expect(without.status).toBe(400);
    const differenceReason = "The right edge is still open";
    const saved = await sendFinding(
      id,
      "PARTLY_REPAIRED",
      { differenceReason },
      kale.accessToken,
    );

    expect(saved.status).toBe(200);
    expect(visitsIn((await repairs(issueId)).body)).toMatchObject([
      { finding: "REPAIRED", differenceReason: null, isOwn: true },
      {
        finding: "PARTLY_REPAIRED",
        differenceReason,
        officer: "Ravi Kale",
        lengthM: 2.4,
        widthM: 1.2,
      },
    ]);
    expect((await decide(submissionId, "approve")).status).toBe(409);
  });
});

describe("approving", () => {
  test("without a site photo and finding is refused", async () => {
    const { issueId, submissionId } = await addWaitingRepair();

    expect((await decide(submissionId, "approve")).status).toBe(409);
    await sendSitePhoto(submissionId);
    expect((await decide(submissionId, "approve")).status).toBe(409);

    expect(await statusOf(issueId)).toBe("IN_PROGRESS");
  });

  test("needs the own visit, not only that of another Officer", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await visitSite(submissionId, "REPAIRED", { token: kale.accessToken });

    for (const action of ["approve", "reject"] as const) {
      const response = await decide(submissionId, action, { reason: "Seen" });
      expect(response.status).toBe(409);
    }
    await visitSite(submissionId);
    expect((await decide(submissionId, "approve")).status).toBe(200);
    expect(await statusOf(issueId)).toBe("RESOLVED");
  });

  test("resolves the issue and tells everyone once", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    const ravi = await createAccount(
      { ...citizen, fullName: "Ravi More", phone: "9876543250" },
      "SYSTEM",
    );
    for (const user of [ravi, asha]) {
      await change(
        `INSERT INTO issue_supports (issue_id, user_id, created_at)
         VALUES (:id, :user_id, SYSTIMESTAMP)`,
        { id: issueId, user_id: user.id },
      );
    }
    await visitSite(submissionId);

    const response = await decide(submissionId, "approve");

    expect(response.status).toBe(200);
    expect(response.body.issue).toMatchObject({
      status: "RESOLVED",
      submissions: [{ state: "APPROVED", isOnTime: true }],
    });
    for (const user of [asha, ravi]) {
      expect(
        (await notified(user)).filter((type) => type === "ISSUE_RESOLVED"),
      ).toHaveLength(1);
    }
    expect((await notified(krishna)).at(-1)).toBe("REPAIR_APPROVED");
    const [issue] = await query(
      `SELECT EXTRACT(DAY FROM feedback_until - resolved_at) AS days
       FROM issues WHERE id = :id`,
      { id: issueId },
    );
    expect(issue).toEqual({ DAYS: 14 });
    expect((await get("/contractor/jobs", krishnaToken)).body.jobs).toEqual([]);
    expect((await get("/officer/visits")).body.visits).toEqual([]);
    expect((await decide(submissionId, "approve")).status).toBe(409);
  });

  test.each([
    ["far away", FAR, "1112 m"],
    ["without a location", {}, null],
  ])("a site photo %s needs a reason", async (_, place, flag) => {
    const { issueId, submissionId } = await addWaitingRepair();
    await visitSite(submissionId, "REPAIRED", { place });
    const view = (await repairs(issueId)).body.issue.submissions[0];
    expect(view).toMatchObject({
      isHidden: false,
      decision: { needsApprovalReason: true },
    });
    expect(view.flags).toHaveLength(flag ? 1 : 0);

    expect((await decide(submissionId, "approve")).status).toBe(400);
    const reason = "The phone had no signal under the bridge";
    expect((await decide(submissionId, "approve", { reason })).status).toBe(
      200,
    );

    expect(await audited("REPAIR_APPROVED")).toEqual([
      { REASON: reason, NEW_VALUE: "APPROVED" },
    ]);
    const ashaToken = (await login(app, asha.phone)).accessToken;
    const seen = await get(`/issues/${issueId}`, ashaToken);
    expect(seen.body.issue.status).toBe("RESOLVED");
    expect(seen.text).not.toContain(reason);
  });

  test("does not make any photo public", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await visitSite(submissionId);
    const { issue } = (await decide(submissionId, "approve")).body;
    const [repair] = issue.submissions;
    const ashaToken = (await login(app, asha.phone)).accessToken;

    const seen = await get(`/issues/${issueId}`, ashaToken);

    expect(seen.text).not.toMatch(/submissions|visits|photos/);
    for (const { photoUrl, thumbnailUrl } of [
      ...repair.photos,
      ...repair.visits[0].photos,
    ]) {
      expect((await get(photoUrl, ashaToken)).status).toBe(403);
      expect((await get(thumbnailUrl, ashaToken)).status).toBe(403);
    }
  });

  test("saves nothing if a notification fails", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await visitSite(submissionId);
    jest.spyOn(console, "error").mockImplementation();
    jest
      .spyOn(notifications, "insertNotification")
      .mockRejectedValue(new Error("No space"));

    expect((await decide(submissionId, "approve")).status).toBe(500);

    jest.restoreAllMocks();
    expect(await statusOf(issueId)).toBe("IN_PROGRESS");
    expect((await repairs(issueId)).body.issue.submissions).toMatchObject([
      { state: "SUBMITTED" },
    ]);
  });
});

describe("the deadline", () => {
  const morning = (day: Day) => timeInCity(day, 10);

  test("that passes while SMKC checks does not count against the contractor", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await moveBack(issueId, morning(daysAgo(12)), morning(daysAgo(8)));
    await setDeadline(issueId, daysAgo(8));
    await visitSite(submissionId);

    const before = (await repairs(issueId)).body.issue;
    expect(before).toMatchObject({ isPaused: true, isOverdue: false });
    const { issue } = (await decide(submissionId, "approve")).body;

    expect(issue.submissions[0]).toMatchObject({
      isOnTime: true,
      completedAt: morning(daysAgo(8)).toISOString(),
    });
    const { IS_ON_TIME, COMPLETED_AT, ENDED_AT } = await job(issueId);
    expect(IS_ON_TIME).toBe(1);
    expect(COMPLETED_AT).toEqual(morning(daysAgo(8)));
    expect(dayInCity(ENDED_AT)).toBe(today());
  });

  test("a repair that was sent late is late", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await moveBack(issueId, morning(daysAgo(12)), morning(daysAgo(8)));
    await setDeadline(issueId, daysAgo(9));
    await visitSite(submissionId);

    await decide(submissionId, "approve");

    expect((await job(issueId)).IS_ON_TIME).toBe(0);
  });

  test("moves by the time the repair waited when it is rejected", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await moveBack(issueId, morning(daysAgo(20)), morning(daysAgo(14)));
    const deadline = workingDay(3);
    await setDeadline(issueId, deadline);
    await visitSite(submissionId, "PARTLY_REPAIRED");

    await decide(submissionId, "reject", { reason: "The edge is loose" });

    // Two weeks with one day off in each.
    const { issue } = (await repairs(issueId)).body;
    expect(issue).toMatchObject({
      isPaused: false,
      deadline: workingDay(12, deadline),
    });
  });

  test("is at least the next working day after a rejection", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await setDeadline(issueId, today());
    await visitSite(submissionId, "NOT_REPAIRED");

    await decide(submissionId, "reject", { reason: "Nothing was done" });

    expect((await repairs(issueId)).body.issue).toMatchObject({
      isPaused: false,
      isOverdue: false,
      deadline: workingDay(1),
    });
  });

  test("stays as late as it was if the job was overdue", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await moveBack(issueId, morning(daysAgo(5)), new Date());
    await setDeadline(issueId, daysAgo(3));
    await visitSite(submissionId, "NOT_REPAIRED");

    await decide(submissionId, "reject", { reason: "Nothing was done" });

    expect((await repairs(issueId)).body.issue).toMatchObject({
      deadline: daysAgo(3),
      isOverdue: true,
    });
  });

  test("a pause by the Officer goes on after a rejection", async () => {
    const issueId = await addStartedJob();
    const paused = await post(`/officer/issues/${issueId}/deadline/pause`).send(
      { reason: "Water pipe burst" },
    );
    expect(paused.status).toBe(200);
    const submissionId = await submitRepair(issueId);
    await visitSite(submissionId, "NOT_REPAIRED");

    await decide(submissionId, "reject", { reason: "Nothing was done" });

    expect((await repairs(issueId)).body.issue).toMatchObject({
      isPaused: true,
      pausedBy: ["OFFICER"],
      deadline: workingDay(7),
    });
    const resumed = await post(
      `/officer/issues/${issueId}/deadline/resume`,
    ).send({ reason: "Pipe is fixed" });
    expect(resumed.status).toBe(200);
  });
});

describe("rejecting", () => {
  test("without a reason is refused", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await visitSite(submissionId, "NOT_REPAIRED");

    for (const body of [{}, { reason: "  " }]) {
      expect((await decide(submissionId, "reject", body)).status).toBe(400);
    }

    expect((await repairs(issueId)).body.issue.submissions).toMatchObject([
      { state: "SUBMITTED" },
    ]);
  });

  test("lets the contractor send another repair, and keeps both", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await visitSite(submissionId, "PARTLY_REPAIRED");
    const reason = "The left edge is loose";
    expect((await decide(submissionId, "reject", { reason })).status).toBe(200);

    expect(await statusOf(issueId)).toBe("IN_PROGRESS");
    expect((await notified(krishna)).at(-1)).toBe("REPAIR_REJECTED");
    const contractorView = await get(
      `/contractor/jobs/${issueId}`,
      krishnaToken,
    );
    expect(contractorView.body.job).toMatchObject({
      isPaused: false,
      submissions: [{ state: "REJECTED", decisionReason: reason }],
    });
    expect(contractorView.text).not.toMatch(/PARTLY|Edges are sealed/);

    const second = await submitRepair(issueId);
    expect((await decide(second, "approve")).status).toBe(409);
    await visitSite(second);
    expect((await decide(second, "approve")).status).toBe(200);

    expect((await repairs(issueId)).body.issue).toMatchObject({
      status: "RESOLVED",
      submissions: [
        {
          id: submissionId,
          state: "REJECTED",
          decisionReason: reason,
          completedAt: null,
          photos: [{}],
          visits: [{ finding: "PARTLY_REPAIRED", photos: [{}] }],
        },
        {
          id: second,
          state: "APPROVED",
          photos: [{}],
          visits: [{ finding: "REPAIRED", photos: [{}] }],
        },
      ],
    });
  });

  test("and approving at the same moment gives one decision", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    await visitSite(submissionId);
    await visitSite(submissionId, "REPAIRED", { token: kale.accessToken });

    const both = await Promise.all([
      decide(submissionId, "approve"),
      decide(submissionId, "reject", { reason: "No" }, kale.accessToken),
    ]);

    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
    const isApproved = both[0].status === 200;
    expect(await statusOf(issueId)).toBe(
      isApproved ? "RESOLVED" : "IN_PROGRESS",
    );
  });
});

describe("a repair that is not there", () => {
  test("alerts every active Admin once", async () => {
    const { issueId, submissionId } = await addWaitingRepair();
    const noSize = { lengthM: undefined, widthM: undefined };

    await visitSite(submissionId, "NOT_REPAIRED", { more: noSize });
    await visitSite(submissionId, "NOT_REPAIRED", { more: noSize });

    expect(await notified(boss.user)).toEqual(["REPAIR_MISMATCH"]);
    const { mismatches } = (
      await get("/admin/repair-mismatches", boss.accessToken)
    ).body;
    expect(mismatches).toMatchObject([
      {
        issueId,
        contractor: "Krishna Roadworks",
        officer: patil.user.fullName,
        submissionState: "SUBMITTED",
      },
    ]);
    expect((await get("/admin/repair-mismatches")).status).toBe(403);

    const path = `/officer/issues/${issueId}/flags/${mismatches[0].flagId}`;
    for (const action of ["clear", "confirm"]) {
      const response = await post(`${path}/${action}`).send({ reason: "Ok" });
      expect(response.status).toBe(403);
    }
  });

  test("is not what partly repaired means", async () => {
    const { submissionId } = await addWaitingRepair();

    await visitSite(submissionId, "PARTLY_REPAIRED");

    expect(await notified(boss.user)).toEqual([]);
  });
});

test("the Officer who assigned the job can be kept from checking it", async () => {
  const { submissionId } = await addWaitingRepair();
  app = createApp({
    ...config,
    verification: { ...config.verification, assignerMayVerify: false },
  });

  expect((await get("/officer/visits")).body.visits).toEqual([]);
  expect((await sendSitePhoto(submissionId)).status).toBe(403);
  for (const action of ["approve", "reject"] as const) {
    const response = await decide(submissionId, action, { reason: "Seen" });
    expect(response.status).toBe(403);
  }

  const { visits } = (await get("/officer/visits", kale.accessToken)).body;
  expect(visits).toHaveLength(1);
  const token = kale.accessToken;
  await visitSite(submissionId, "REPAIRED", { token });
  expect((await decide(submissionId, "approve", {}, token)).status).toBe(200);
});
