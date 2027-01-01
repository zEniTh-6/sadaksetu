import { randomUUID } from "node:crypto";
import type { Express } from "express";
import request from "supertest";
import sharp from "sharp";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import * as notifications from "../src/db/notifications";
import { closePool, query, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { changeStatus, type IssueStatus } from "../src/domain/issueStatus";
import type { ReportForm } from "../src/issues/reportForm";
import { submitReport } from "../src/issues/reports";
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

const SANGLI = { lat: 16.8524, lng: 74.5815 };
const METRES_PER_DEGREE = 111_195;

let app: Express;
let photo: Buffer;
let token: string;
let officerId: number;
let asha: User;
let sunil: User;
let priya: User;

beforeAll(async () => {
  await openTestDatabase();
  photo = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "grey" },
  })
    .jpeg()
    .toBuffer();
});
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(loadTestConfig());
  const staff = await createAndLogin(app, officer);
  token = staff.accessToken;
  officerId = staff.user.id;
  asha = await createAccount(citizen, "SYSTEM");
  sunil = await createAccount(
    { ...citizen, fullName: "Sunil More", phone: "9876543220" },
    "SYSTEM",
  );
  priya = await createAccount(
    { ...citizen, fullName: "Priya Desai", phone: "9876543221" },
    "SYSTEM",
  );
});

afterEach(() => jest.restoreAllMocks());

async function reportIssue(
  reporter: User,
  changes: Partial<ReportForm> = {},
): Promise<number> {
  const { issueId } = await submitReport(
    reporter,
    {
      description: "Deep pothole near the bus stand",
      ...SANGLI,
      client_request_id: randomUUID(),
      ...changes,
    },
    photo,
    new Date(),
    { ...loadTestConfig().reports, reportsPerHour: 100 },
  );
  return issueId;
}

function get(path: string, as = token) {
  return request(app).get(path).auth(as, { type: "bearer" });
}

function post(path: string, body: object = {}, as = token) {
  return request(app).post(path).auth(as, { type: "bearer" }).send(body);
}

function act(issueId: number, action: string, body: object = {}) {
  return post(`/officer/issues/${issueId}/${action}`, body);
}

async function support(issueId: number, user: User) {
  const { accessToken } = await login(app, user.phone);
  const response = await post(`/issues/${issueId}/support`, {}, accessToken);
  expect(response.status).toBe(201);
}

async function setStatus(issueId: number, status: IssueStatus) {
  await withTransaction((connection) =>
    connection.execute("UPDATE issues SET status = :status WHERE id = :id", {
      id: issueId,
      status,
    }),
  );
}

async function addFlag(issueId: number, type: string): Promise<number> {
  await withTransaction((connection) =>
    connection.execute(
      `INSERT INTO issue_flags (issue_id, flag_type, raised_source, reason, created_at)
       VALUES (:issue_id, :flag_type, 'SYSTEM', 'Test', SYSTIMESTAMP)`,
      { issue_id: issueId, flag_type: type },
    ),
  );
  const [row] = await query<{ ID: number }>(
    "SELECT id FROM issue_flags WHERE issue_id = :issue_id AND flag_type = :flag_type",
    { issue_id: issueId, flag_type: type },
  );
  return row.ID;
}

function officerAudit() {
  return query(
    `SELECT action, issue_id, old_value, new_value, reason, evidence_refs
     FROM audit_log WHERE actor_id = :id AND action <> 'LOGIN' ORDER BY id`,
    { id: officerId },
  );
}

async function notificationsOf(user: User) {
  const { accessToken } = await login(app, user.phone);
  return (await get("/me/notifications", accessToken)).body;
}

function supportersOf(issueId: number) {
  return query<{ USER_ID: number; FROM_ISSUE_ID: number | null }>(
    `SELECT user_id, from_issue_id FROM issue_supports
     WHERE issue_id = :id ORDER BY user_id`,
    { id: issueId },
  );
}

describe("access", () => {
  const endpoints = [
    ["get", "/officer/queue"],
    ["get", "/officer/issues/1"],
    ["post", "/officer/issues/1/accept"],
    ["post", "/officer/issues/1/reject"],
    ["post", "/officer/issues/1/link-duplicate"],
    ["post", "/officer/issues/1/request-info"],
    ["post", "/officer/issues/1/flags/1/clear"],
    ["post", "/officer/issues/1/flags/1/confirm"],
  ] as const;

  test("officer endpoints refuse everyone else", async () => {
    const { accessToken } = await login(app, citizen.phone);
    const supervisor = await createAndLogin(app, admin);

    for (const [method, path] of endpoints) {
      for (const as of [accessToken, supervisor.accessToken]) {
        const call = request(app)[method](path);
        expect((await call.auth(as, { type: "bearer" })).status).toBe(403);
      }
      expect((await request(app)[method](path)).status).toBe(401);
    }
  });

  test("an unknown issue gives 404", async () => {
    expect((await get("/officer/issues/999999999")).status).toBe(404);
    expect((await act(999999999, "accept")).status).toBe(404);
  });
});

describe("GET /officer/queue", () => {
  test("lists REPORTED issues, oldest first, in pages", async () => {
    const first = await reportIssue(asha);
    const accepted = await reportIssue(asha);
    const rejected = await reportIssue(asha);
    const second = await reportIssue(sunil);
    const third = await reportIssue(sunil);
    await act(accepted, "accept");
    await act(rejected, "reject", { reason: "NOT_A_POTHOLE" });

    const page1 = (await get("/officer/queue?pageSize=2")).body;
    const page2 = (await get("/officer/queue?pageSize=2&page=2")).body;

    const ids = (page: { issues: { id: number }[] }) =>
      page.issues.map((issue) => issue.id);
    expect(ids(page1)).toEqual([first, second]);
    expect(page1).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(ids(page2)).toEqual([third]);
    expect((await get("/officer/queue?page=9")).body.issues).toEqual([]);
    expect((await get("/officer/queue?page=0")).status).toBe(400);
    expect((await get("/officer/queue?pageSize=101")).status).toBe(400);
  });

  test("shows flags and support for each issue", async () => {
    const supported = await reportIssue(asha);
    const other = await reportIssue(asha);
    await support(supported, sunil);
    await support(supported, priya);

    const { issues } = (await get("/officer/queue")).body;

    expect(issues).toMatchObject([
      {
        id: supported,
        supportCount: 2,
        distinctSupporters: 2,
        firstSupportAt: expect.any(String),
        lastSupportAt: expect.any(String),
        flags: [
          {
            type: "VALIDATION_PENDING",
            reason: "The photo has not been checked yet",
          },
        ],
      },
      { id: other, supportCount: 0, firstSupportAt: null, flags: [{}] },
    ]);
    expect(issues[0].firstSupportAt < issues[0].lastSupportAt).toBe(true);
  });
});

describe("GET /officer/issues/:id", () => {
  test("shows everything needed for the review", async () => {
    const id = await reportIssue(asha, {
      device_lat: SANGLI.lat + 120 / METRES_PER_DEGREE,
      device_lng: SANGLI.lng,
      device_accuracy_m: 15,
    });
    const near = await reportIssue(sunil, {
      lat: SANGLI.lat + 30 / METRES_PER_DEGREE,
    });
    await reportIssue(sunil, { lat: SANGLI.lat + 200 / METRES_PER_DEGREE });
    const closed = await reportIssue(sunil);
    await act(closed, "reject", { reason: "UNCLEAR_PHOTO" });

    const response = await get(`/officer/issues/${id}`);

    expect(response.status).toBe(200);
    const { issue } = response.body;
    expect(issue).toMatchObject({
      id,
      description: "Deep pothole near the bus stand",
      latitude: SANGLI.lat,
      longitude: SANGLI.lng,
      photoUrl: `/issues/${id}/photo`,
      photo: { accuracyM: 15 },
      deviceDistanceM: 120,
      reporter: { fullName: "Asha Patil" },
      flags: [{ type: "VALIDATION_PENDING", confirmation: null }],
      supportCount: 0,
      timeline: [{ status: "REPORTED" }],
      duplicateOf: null,
      duplicates: [],
      infoRequests: [],
    });
    expect(issue.possibleDuplicates).toMatchObject([
      { id: near, distanceM: 30, status: "REPORTED" },
    ]);
    expect(issue.possibleDuplicates).toHaveLength(1);
  });

  test("a missing device location gives no distance", async () => {
    const id = await reportIssue(asha);

    const { issue } = (await get(`/officer/issues/${id}`)).body;

    expect(issue.deviceDistanceM).toBeNull();
  });
});

describe("accept", () => {
  test("acknowledges the issue and tells the reporter", async () => {
    const id = await reportIssue(asha);

    const response = await act(id, "accept");

    expect(response.status).toBe(200);
    expect(response.body.issue).toMatchObject({
      status: "ACKNOWLEDGED",
      timeline: [{ status: "REPORTED" }, { status: "ACKNOWLEDGED" }],
      lastUpdateAt: response.body.issue.timeline[1].changedAt,
    });
    expect(await officerAudit()).toEqual([
      {
        ACTION: "STATUS_CHANGED",
        ISSUE_ID: id,
        OLD_VALUE: "REPORTED",
        NEW_VALUE: "ACKNOWLEDGED",
        REASON: null,
        EVIDENCE_REFS: null,
      },
    ]);
    expect(await notificationsOf(asha)).toEqual({
      notifications: [
        {
          id: expect.any(Number),
          issueId: id,
          eventType: "ISSUE_ACCEPTED",
          message: null,
          isRead: false,
          lateCounts: null,
          jobCount: null,
          issue: {
            reference: expect.stringContaining(String(id)),
            status: "ACKNOWLEDGED",
            closureType: null,
            isOwnReport: true,
            isOwnOpenJob: false,
          },
          createdAt: expect.any(String),
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
      unread: 1,
    });
  });

  test("refuses an issue that is already ACKNOWLEDGED", async () => {
    const id = await reportIssue(asha);
    await act(id, "accept");

    expect((await act(id, "accept")).status).toBe(409);
    expect(await officerAudit()).toHaveLength(1);
  });

  test("only one of two officers' clicks counts", async () => {
    const id = await reportIssue(asha);

    const responses = await Promise.all([act(id, "accept"), act(id, "accept")]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    expect(await officerAudit()).toHaveLength(1);
  });

  test("saves nothing when a step fails", async () => {
    jest.spyOn(console, "error").mockImplementation();
    const id = await reportIssue(asha);
    jest
      .spyOn(notifications, "insertNotification")
      .mockRejectedValue(new Error("connection lost"));

    expect((await act(id, "accept")).status).toBe(500);

    const { issue } = (await get(`/officer/issues/${id}`)).body;
    expect(issue.status).toBe("REPORTED");
    expect(issue.timeline).toHaveLength(1);
    expect(await officerAudit()).toEqual([]);
  });
});

describe("reject", () => {
  test("closes the issue and gives the reporter the reason", async () => {
    const id = await reportIssue(asha);
    const reason = "The photo is not clear enough: Too dark";

    const response = await act(id, "reject", {
      reason: "UNCLEAR_PHOTO",
      details: "Too dark",
    });

    expect(response.status).toBe(200);
    expect(await officerAudit()).toMatchObject([
      {
        ACTION: "ISSUE_CLOSED",
        OLD_VALUE: "REPORTED",
        NEW_VALUE: "REJECTED",
        REASON: reason,
      },
    ]);
    expect((await notificationsOf(asha)).notifications).toMatchObject([
      { issueId: id, eventType: "ISSUE_REJECTED", message: reason },
    ]);
    const { accessToken } = await login(app, asha.phone);
    expect(
      (await get(`/issues/${id}`, accessToken)).body.issue.closure,
    ).toMatchObject({ type: "REJECTED", reason });
    const nearby = `/issues/nearby?lat=${SANGLI.lat}&lng=${SANGLI.lng}`;
    expect((await get(nearby, accessToken)).body.issues).toEqual([]);
  });

  test("also works for an ACKNOWLEDGED issue, but not later", async () => {
    const acknowledged = await reportIssue(asha);
    await act(acknowledged, "accept");
    const started = await reportIssue(asha);
    await setStatus(started, "IN_PROGRESS");
    const body = { reason: "OTHER", details: "Private road" };

    const response = await act(acknowledged, "reject", body);

    expect(response.status).toBe(200);
    expect(response.body.issue.closure.reason).toBe("Private road");
    expect((await act(acknowledged, "reject", body)).status).toBe(409);
    expect((await act(acknowledged, "accept")).status).toBe(409);
    expect((await act(started, "reject", body)).status).toBe(409);
  });

  test.each([
    ["no reason", {}],
    ["an empty reason", { reason: "" }],
    ["a reason that is not on the list", { reason: "I do not like it" }],
    ["OTHER without details", { reason: "OTHER", details: " " }],
  ])("refuses %s", async (_text, body) => {
    const id = await reportIssue(asha);

    expect((await act(id, "reject", body)).status).toBe(400);
    expect(await officerAudit()).toEqual([]);
    expect((await get("/officer/queue")).body.total).toBe(1);
  });
});

describe("link-duplicate", () => {
  test("moves support without counting anyone twice", async () => {
    const main = await reportIssue(asha);
    const duplicate = await reportIssue(sunil);
    const vijay = await createAccount(
      { ...citizen, fullName: "Vijay Shinde", phone: "9876543222" },
      "SYSTEM",
    );
    await support(main, priya);
    await support(duplicate, priya);
    await support(duplicate, asha);
    await support(duplicate, vijay);

    const response = await act(duplicate, "link-duplicate", {
      mainIssueId: main,
      reason: "Same pothole",
    });

    expect(response.status).toBe(200);
    expect(response.body.issue).toMatchObject({
      status: "REPORTED",
      closure: { type: "DUPLICATE", reason: "Same pothole" },
      duplicateOf: main,
      supportCount: 3,
      timeline: [{ status: "REPORTED" }],
    });
    expect(await supportersOf(main)).toEqual([
      { USER_ID: sunil.id, FROM_ISSUE_ID: duplicate },
      { USER_ID: priya.id, FROM_ISSUE_ID: null },
      { USER_ID: vijay.id, FROM_ISSUE_ID: duplicate },
    ]);
    const { issue } = (await get(`/officer/issues/${main}`)).body;
    expect(issue).toMatchObject({
      status: "REPORTED",
      closure: null,
      duplicates: [duplicate],
      supportCount: 3,
      timeline: [{ status: "REPORTED" }],
    });
    expect(await officerAudit()).toEqual([
      {
        ACTION: "ISSUE_CLOSED",
        ISSUE_ID: duplicate,
        OLD_VALUE: "REPORTED",
        NEW_VALUE: "DUPLICATE",
        REASON: "Same pothole",
        EVIDENCE_REFS: `issue:${main},supports:2`,
      },
    ]);
    expect((await notificationsOf(sunil)).notifications).toMatchObject([
      { eventType: "ISSUE_DUPLICATE", message: "Same pothole" },
    ]);
  });

  test("skips a second report by the same citizen", async () => {
    const main = await reportIssue(asha);
    const again = await reportIssue(asha);

    await act(again, "link-duplicate", { mainIssueId: main, reason: "Same" });

    expect(await supportersOf(main)).toEqual([]);
  });

  test("confirms a link that was already suggested", async () => {
    const main = await reportIssue(asha);
    const duplicate = await reportIssue(sunil);
    await withTransaction((connection) =>
      connection.execute(
        `INSERT INTO issue_links (issue_id, main_issue_id, link_type, state, created_at)
         VALUES (:issue_id, :main_issue_id, 'DUPLICATE', 'SUGGESTED', SYSTIMESTAMP)`,
        { issue_id: duplicate, main_issue_id: main },
      ),
    );

    const response = await act(duplicate, "link-duplicate", {
      mainIssueId: main,
      reason: "Same",
    });

    expect(response.status).toBe(200);
    expect(
      await query("SELECT state, decided_by, distance_m FROM issue_links"),
    ).toEqual([{ STATE: "CONFIRMED", DECIDED_BY: officerId, DISTANCE_M: 0 }]);
  });

  test("refuses chains, closed main issues and an issue itself", async () => {
    const main = await reportIssue(asha);
    const duplicate = await reportIssue(sunil);
    const other = await reportIssue(priya);
    const resolved = await reportIssue(priya);
    await setStatus(resolved, "RESOLVED");
    const link = (id: number, mainIssueId: number) =>
      act(id, "link-duplicate", { mainIssueId, reason: "Same" });
    await link(duplicate, main);

    expect((await link(main, other)).status).toBe(409);
    expect((await link(other, duplicate)).status).toBe(409);
    expect((await link(other, resolved)).status).toBe(409);
    expect((await link(other, 999999999)).status).toBe(409);
    expect((await link(duplicate, other)).status).toBe(409);
    expect((await link(other, other)).status).toBe(400);
    expect(
      (await act(other, "link-duplicate", { mainIssueId: main })).status,
    ).toBe(400);
    for (const mainIssueId of [true, [main], String(main)]) {
      const body = { mainIssueId, reason: "Same" };
      expect((await act(other, "link-duplicate", body)).status).toBe(400);
    }
    expect(await officerAudit()).toHaveLength(1);
    expect(await supportersOf(main)).toHaveLength(1);
  });

  test("two issues linked to each other at once: one stays open", async () => {
    const a = await reportIssue(asha);
    const b = await reportIssue(sunil);

    const responses = await Promise.all([
      act(a, "link-duplicate", { mainIssueId: b, reason: "Same" }),
      act(b, "link-duplicate", { mainIssueId: a, reason: "Same" }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    expect((await get("/officer/queue")).body.total).toBe(1);
  });
});

describe("request-info", () => {
  const form = () => ({
    message: "Which side of the road is it on?",
    clientRequestId: randomUUID(),
  });

  test("asks the reporter and keeps the status", async () => {
    const id = await reportIssue(asha);
    const body = form();

    const response = await act(id, "request-info", body);
    const retry = await act(id, "request-info", body);

    expect(response.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(retry.body.issue).toMatchObject({
      status: "REPORTED",
      infoRequests: [{ question: body.message, answer: null }],
      flags: [{ type: "VALIDATION_PENDING" }, { type: "PENDING_REVIEW" }],
    });
    expect(await officerAudit()).toMatchObject([
      {
        ACTION: "INFO_REQUESTED",
        NEW_VALUE: "PENDING_REVIEW",
        REASON: body.message,
      },
    ]);
    expect((await notificationsOf(asha)).notifications).toMatchObject([
      { eventType: "INFO_REQUESTED", message: body.message },
    ]);
  });

  test("a second question does not raise the flag twice", async () => {
    const id = await reportIssue(asha);
    await act(id, "request-info", form());

    const { issue } = (await act(id, "request-info", form())).body;

    expect(issue.infoRequests).toHaveLength(2);
    expect(issue.flags).toHaveLength(2);
    expect(await officerAudit()).toHaveLength(2);
  });

  test("needs a message and a REPORTED issue", async () => {
    const id = await reportIssue(asha);
    expect(
      (await act(id, "request-info", { ...form(), message: " " })).status,
    ).toBe(400);
    await act(id, "accept");
    expect((await act(id, "request-info", form())).status).toBe(409);
  });
});

describe("flags", () => {
  const reason = "Checked the photo";

  test("clears a flag once", async () => {
    const id = await reportIssue(asha);
    const flag = await addFlag(id, "SUSPICIOUS");

    const response = await act(id, `flags/${flag}/clear`, { reason });

    expect(response.status).toBe(200);
    expect(response.body.issue.status).toBe("REPORTED");
    expect(response.body.issue.flags).toMatchObject([
      { type: "VALIDATION_PENDING" },
    ]);
    expect(await officerAudit()).toMatchObject([
      { ACTION: "FLAG_CLEARED", OLD_VALUE: "SUSPICIOUS", REASON: reason },
    ]);
    expect((await act(id, `flags/${flag}/clear`, { reason })).status).toBe(404);
  });

  test("a confirmed flag stays open and can still be cleared", async () => {
    const id = await reportIssue(asha);
    const flag = await addFlag(id, "SUSPICIOUS");

    const response = await act(id, `flags/${flag}/confirm`, { reason });

    expect(response.status).toBe(200);
    expect(response.body.issue.flags[1]).toMatchObject({
      id: flag,
      confirmation: { reason, confirmedAt: expect.any(String) },
    });
    expect((await act(id, `flags/${flag}/confirm`, { reason })).status).toBe(
      409,
    );
    expect((await act(id, `flags/${flag}/clear`, { reason })).status).toBe(200);
    expect(await officerAudit()).toMatchObject([
      { ACTION: "FLAG_CONFIRMED", NEW_VALUE: "SUSPICIOUS" },
      { ACTION: "FLAG_CLEARED" },
    ]);
  });

  test("refuses what an officer may not decide", async () => {
    const id = await reportIssue(asha);
    const other = await reportIssue(asha);
    const suspicious = await addFlag(id, "SUSPICIOUS");
    const escalated = await addFlag(id, "ESCALATED");
    const pending = await query<{ ID: number }>(
      `SELECT id FROM issue_flags
       WHERE issue_id = :id AND flag_type = 'VALIDATION_PENDING'`,
      { id },
    );
    const statusOf = async (path: string, body: object = { reason }) =>
      (await post(`/officer/issues/${path}`, body)).status;

    expect(await statusOf(`${id}/flags/${suspicious}/clear`, {})).toBe(400);
    expect(await statusOf(`${id}/flags/${suspicious}/confirm`, {})).toBe(400);
    expect(await statusOf(`${other}/flags/${suspicious}/clear`)).toBe(404);
    expect(await statusOf(`${id}/flags/${escalated}/clear`)).toBe(403);
    expect(await statusOf(`${id}/flags/${escalated}/confirm`)).toBe(403);
    expect(await statusOf(`${id}/flags/${pending[0].ID}/confirm`)).toBe(409);
    expect(await officerAudit()).toEqual([]);
  });
});

describe("changeStatus", () => {
  async function change(
    user: User,
    issueId: number,
    to: IssueStatus,
    reason?: string,
  ) {
    return withTransaction((connection) =>
      changeStatus(connection, user, issueId, to, reason),
    );
  }

  test("reopening starts a new repair round", async () => {
    const supervisor = await createAccount(admin, "SYSTEM");
    const id = await reportIssue(asha);
    await setStatus(id, "RESOLVED");

    await change(supervisor, id, "ACKNOWLEDGED", "The pothole is back");

    expect(
      await query(
        "SELECT status, repair_round, resolved_at FROM issues WHERE id = :id",
        { id },
      ),
    ).toEqual([{ STATUS: "ACKNOWLEDGED", REPAIR_ROUND: 2, RESOLVED_AT: null }]);
    expect(
      await query(
        `SELECT from_status, to_status, actor_role, reason
         FROM issue_status_history WHERE issue_id = :id ORDER BY id`,
        { id },
      ),
    ).toMatchObject([
      { FROM_STATUS: null, TO_STATUS: "REPORTED", ACTOR_ROLE: "CITIZEN" },
      {
        FROM_STATUS: "RESOLVED",
        TO_STATUS: "ACKNOWLEDGED",
        ACTOR_ROLE: "ADMIN",
        REASON: "The pothole is back",
      },
    ]);
  });

  test("nobody can start or resolve work without the repair records", async () => {
    const contractor = await createAccount(
      {
        role: "CONTRACTOR",
        fullName: "Nitin Jadhav",
        phone: "9876543223",
        password: PASSWORD,
        companyName: "Krishna Roadworks",
      },
      "SYSTEM",
    );
    const ravi = { ...contractor, id: officerId, role: "OFFICER" } as User;
    const supervisor = await createAccount(admin, "SYSTEM");
    const id = await reportIssue(asha);

    await setStatus(id, "ACKNOWLEDGED");
    await expect(change(contractor, id, "IN_PROGRESS")).rejects.toThrow(
      "not assigned to you",
    );
    await setStatus(id, "IN_PROGRESS");
    await expect(change(contractor, id, "RESOLVED")).rejects.toThrow(
      "may not set",
    );
    await expect(change(ravi, id, "RESOLVED")).rejects.toThrow("may not set");
    await expect(change(supervisor, id, "RESOLVED")).rejects.toThrow(
      "no approved repair",
    );
    expect(await officerAudit()).toEqual([]);
  });
});

test("notifications are private and paginated", async () => {
  const first = await reportIssue(asha);
  const second = await reportIssue(asha);
  await act(first, "accept");
  await act(second, "accept");
  const { accessToken } = await login(app, asha.phone);

  const page = await get("/me/notifications?pageSize=1&page=2", accessToken);

  expect(page.body).toMatchObject({
    notifications: [{ issueId: first }],
    total: 2,
  });
  expect((await notificationsOf(sunil)).notifications).toEqual([]);
  expect((await request(app).get("/me/notifications")).status).toBe(401);
});
