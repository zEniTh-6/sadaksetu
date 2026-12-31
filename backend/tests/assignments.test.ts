import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import * as notifications from "../src/db/notifications";
import { insertIssue } from "../src/db/issues";
import { closePool, query, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { changeStatus, type IssueStatus } from "../src/domain/issueStatus";
import {
  addWorkingDays,
  dayInCity,
  nextDay,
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

const today = () => dayInCity(new Date());

function daysFrom(day: Day, days: number): Day {
  return days === 0
    ? day
    : days > 0
      ? daysFrom(nextDay(day), days - 1)
      : new Date(Date.parse(day) + days * 86_400_000)
          .toISOString()
          .slice(0, 10);
}

function workingDay(count: number, from = today()): Day {
  const calendar = { weeklyDaysOff: ["SUNDAY" as const], periods: [] };
  return addWorkingDays(from, count, "NORMAL", calendar)!.day;
}

// Every test creates accounts, and hashing their passwords takes time.
jest.setTimeout(30_000);

let app: Express;
let token: string;
let officerId: number;
let asha: User;
let krishna: User;
let warana: User;

beforeAll(openTestDatabase);
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(loadTestConfig());
  const staff = await createAndLogin(app, officer);
  token = staff.accessToken;
  officerId = staff.user.id;
  asha = await createAccount(citizen, "SYSTEM");
  krishna = await addContractor("Krishna Roadworks", "9876543230");
  warana = await addContractor("Warana Infra", "9876543231");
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

function addIssue(
  priority: string | null = "NORMAL",
  status: IssueStatus = "ACKNOWLEDGED",
): Promise<number> {
  return withTransaction(async (connection) => {
    const id = await insertIssue(connection, {
      reporterId: asha.id,
      status,
      description: "Deep pothole",
      latitude: 16.8524,
      longitude: 74.5815,
    });
    await connection.execute(
      "UPDATE issues SET priority = :priority WHERE id = :id",
      { id, priority },
    );
    return id;
  });
}

function change(sql: string, binds: Record<string, string | number>) {
  return withTransaction((connection) => connection.execute(sql, binds));
}

function addPeriod(
  type: string,
  firstDay: Day,
  lastDay: Day,
  appliesToHigh = 0,
) {
  return change(
    `INSERT INTO calendar_periods (name, period_type, first_day, last_day,
                                   applies_to_high, created_at)
     VALUES (:type || ' test', :type, TO_DATE(:first_day, 'YYYY-MM-DD'),
             TO_DATE(:last_day, 'YYYY-MM-DD'), :high, SYSTIMESTAMP)`,
    { type, first_day: firstDay, last_day: lastDay, high: appliesToHigh },
  );
}

function get(path: string, as = token) {
  return request(app).get(path).auth(as, { type: "bearer" });
}

function act(issueId: number, action: string, body: object = {}) {
  return request(app)
    .post(`/officer/issues/${issueId}/${action}`)
    .auth(token, { type: "bearer" })
    .send(body);
}

function assign(issueId: number, contractor: User, fields: object = {}) {
  return act(issueId, "assign", {
    contractorId: contractor.contractorId,
    deadline: workingDay(7),
    ...fields,
  });
}

function reassign(issueId: number, contractor: User, fields: object = {}) {
  return act(issueId, "reassign", {
    contractorId: contractor.contractorId,
    deadline: workingDay(7),
    reason: "Too much other work",
    ...fields,
  });
}

async function load(issueId: number) {
  const response = await get(`/officer/issues/${issueId}/assignment`);
  expect(response.status).toBe(200);
  return response.body.issue;
}

function audit(prefix: string) {
  return query(
    `SELECT actor_id, action, issue_id, old_value, new_value, reason
     FROM audit_log
     WHERE action LIKE :prefix ORDER BY id`,
    { prefix: `${prefix}%` },
  );
}

function notified(user: User) {
  return query(
    `SELECT event_type, issue_id, message FROM notifications
     WHERE user_id = :id ORDER BY id`,
    { id: user.id },
  );
}

async function tokenOf(user: User) {
  return (await login(app, user.phone)).accessToken;
}

async function ownJobs(user: User) {
  const response = await get("/me/assignments", await tokenOf(user));
  expect(response.status).toBe(200);
  return response.body.assignments;
}

function count(table: string) {
  return query(`SELECT id FROM ${table}`).then((rows) => rows.length);
}

// Moves the events of the newest job into the past.
function moveEvents(days: number, deadline: Day) {
  return change(
    `UPDATE deadline_events
     SET created_at = created_at - NUMTODSINTERVAL(:days, 'DAY'),
         deadline_on = TO_DATE(:deadline, 'YYYY-MM-DD')
     WHERE assignment_id = (SELECT MAX(id) FROM assignments)`,
    { days, deadline },
  );
}

test("only officers may assign, only contractors have jobs", async () => {
  const id = await addIssue();
  const supervisor = await createAndLogin(app, admin);
  const tokens = [
    supervisor.accessToken,
    await tokenOf(asha),
    await tokenOf(krishna),
  ];

  for (const [method, path] of [
    ["get", "/officer/assignments"],
    ["get", "/officer/contractors"],
    ["get", `/officer/issues/${id}/assignment`],
    ["post", `/officer/issues/${id}/assign`],
    ["post", `/officer/issues/${id}/reassign`],
    ["post", `/officer/issues/${id}/deadline`],
    ["post", `/officer/issues/${id}/deadline/pause`],
    ["post", `/officer/issues/${id}/deadline/resume`],
  ] as const) {
    expect((await request(app)[method](path)).status).toBe(401);
    for (const as of tokens) {
      const call = request(app)[method](path);
      expect((await call.auth(as, { type: "bearer" })).status).toBe(403);
    }
  }
  for (const as of [token, supervisor.accessToken, await tokenOf(asha)]) {
    expect((await get("/me/assignments", as)).status).toBe(403);
  }
});

describe("assigning", () => {
  test("keeps the status, starts the clock and tells the contractor", async () => {
    const id = await addIssue();

    const response = await assign(id, krishna, {
      instructions: " Use hot mix ",
    });

    expect(response.status).toBe(201);
    const { issue } = response.body;
    expect(issue).toMatchObject({
      id,
      status: "ACKNOWLEDGED",
      job: {
        contractor: { companyName: "Krishna Roadworks" },
        instructions: "Use hot mix",
        startedAt: null,
        deadline: workingDay(7),
        remainingDays: 7,
        isPaused: false,
        isOverdue: false,
        suggestedDeadline: null,
        events: [{ type: "STARTED", deadline: workingDay(7) }],
      },
      earlierJobs: [],
    });
    expect(await audit("JOB")).toEqual([
      {
        ACTOR_ID: officerId,
        ACTION: "JOB_ASSIGNED",
        ISSUE_ID: id,
        OLD_VALUE: null,
        NEW_VALUE: "Krishna Roadworks",
        REASON: null,
      },
    ]);
    expect(await notified(krishna)).toEqual([
      { EVENT_TYPE: "JOB_ASSIGNED", ISSUE_ID: id, MESSAGE: "Use hot mix" },
    ]);
  });

  test("is refused before a priority is set", async () => {
    const id = await addIssue(null);

    const response = await assign(id, krishna);

    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/Set a priority/);
    expect((await load(id)).defaultDeadline).toBeNull();
    expect(await count("assignments")).toBe(0);
  });

  test("is refused for other statuses and closed issues", async () => {
    const closed = await addIssue();
    await act(closed, "reject", { reason: "NOT_A_POTHOLE" });

    for (const id of [
      await addIssue("NORMAL", "REPORTED"),
      await addIssue("NORMAL", "IN_PROGRESS"),
      await addIssue("NORMAL", "RESOLVED"),
      closed,
    ]) {
      expect((await assign(id, krishna)).status).toBe(409);
    }
    expect((await assign(999999999, krishna)).status).toBe(404);
    expect(await count("assignments")).toBe(0);
  });

  test("of two officers at once, only one assigns", async () => {
    const id = await addIssue();

    const responses = await Promise.all([
      assign(id, krishna),
      assign(id, warana),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await count("assignments")).toBe(1);
  });

  test("refuses invalid input and inactive contractors", async () => {
    const id = await addIssue();

    for (const [fields, status] of [
      [{ deadline: daysFrom(today(), -1) }, 400],
      [{ deadline: "tomorrow" }, 400],
      [{ contractorId: "1" }, 400],
      [{ instructions: "a".repeat(1001) }, 400],
      [{ contractorId: 999999 }, 409],
    ] as const) {
      expect((await assign(id, krishna, fields)).status).toBe(status);
    }
    await change("UPDATE contractors SET is_active = 0 WHERE id = :id", {
      id: krishna.contractorId!,
    });
    expect((await assign(id, krishna)).status).toBe(409);
    expect(await count("assignments")).toBe(0);
  });

  test("saves nothing if the notification fails", async () => {
    const id = await addIssue();
    jest.spyOn(console, "error").mockImplementation();
    jest
      .spyOn(notifications, "insertNotification")
      .mockRejectedValue(new Error("no space"));

    expect((await assign(id, krishna)).status).toBe(500);

    expect(await count("assignments")).toBe(0);
    expect(await count("deadline_events")).toBe(0);
    expect(await audit("JOB")).toEqual([]);
  });
});

describe("the default deadline", () => {
  test("depends on the priority and skips holidays", async () => {
    const until = daysFrom(today(), 5);
    await addPeriod("HOLIDAY", daysFrom(today(), 1), until);

    for (const [priority, workingDays] of [
      ["HIGH", 2],
      ["NORMAL", 7],
      ["LOW", 15],
    ] as const) {
      const { defaultDeadline } = await load(await addIssue(priority));
      expect(defaultDeadline).toMatchObject({
        deadline: workingDay(workingDays, until),
        workingDays,
        skipped: [{ name: "HOLIDAY test", type: "HOLIDAY" }],
      });
    }
  });

  test("a restricted period delays HIGH only if it says so", async () => {
    const until = daysFrom(today(), 40);
    await addPeriod("RESTRICTED", today(), until);
    const high = await addIssue("HIGH");

    expect(await load(high)).toMatchObject({
      defaultDeadline: { deadline: workingDay(2), skipped: [] },
      restrictedPeriods: [{ firstDay: today(), lastDay: until }],
    });
    expect((await load(await addIssue("LOW"))).defaultDeadline.deadline).toBe(
      workingDay(15, until),
    );

    await change("UPDATE calendar_periods SET applies_to_high = :high", {
      high: 1,
    });
    expect((await load(high)).defaultDeadline.deadline).toBe(
      workingDay(2, until),
    );
  });

  test("is stored next to the date that the Officer chose", async () => {
    const id = await addIssue();
    await assign(id, krishna, { deadline: workingDay(3) });

    expect(
      await query(
        `SELECT TO_CHAR(default_deadline_on, 'YYYY-MM-DD') AS day FROM assignments`,
      ),
    ).toEqual([{ DAY: workingDay(7) }]);
    expect((await load(id)).job.deadline).toBe(workingDay(3));
  });
});

describe("moving the deadline", () => {
  test("needs a reason", async () => {
    const id = await addIssue();
    await assign(id, krishna);

    for (const reason of [undefined, "", "  "]) {
      for (const [action, body] of [
        ["deadline", { deadline: workingDay(9), reason }],
        ["deadline/pause", { reason }],
        ["deadline/resume", { reason }],
      ] as const) {
        expect((await act(id, action, body)).status).toBe(400);
      }
    }
    expect((await load(id)).job.events).toHaveLength(1);
    expect(await audit("DEADLINE")).toEqual([]);
  });

  test("later and earlier are both audited and announced", async () => {
    const id = await addIssue();
    await assign(id, krishna);
    const move = (deadline: Day, reason: string) =>
      act(id, "deadline", { deadline, reason });

    expect((await move(workingDay(9), "Rain")).status).toBe(200);
    const { body } = await move(today(), "School opens");

    expect(body.issue.job).toMatchObject({
      deadline: today(),
      remainingDays: 0,
      isOverdue: false,
      events: [
        { type: "STARTED" },
        { type: "EXTENDED", reason: "Rain" },
        { type: "SHORTENED", reason: "School opens" },
      ],
    });
    expect((await move(today(), "Again")).status).toBe(409);
    expect((await move(daysFrom(today(), -1), "Past")).status).toBe(400);
    expect(await audit("DEADLINE")).toMatchObject([
      {
        ACTION: "DEADLINE_EXTENDED",
        OLD_VALUE: workingDay(7),
        NEW_VALUE: workingDay(9),
        REASON: "Rain",
      },
      {
        ACTION: "DEADLINE_SHORTENED",
        OLD_VALUE: workingDay(9),
        NEW_VALUE: today(),
        REASON: "School opens",
      },
    ]);
    expect((await notified(krishna)).slice(1)).toEqual([
      { EVENT_TYPE: "DEADLINE_CHANGED", ISSUE_ID: id, MESSAGE: "Rain" },
      { EVENT_TYPE: "DEADLINE_CHANGED", ISSUE_ID: id, MESSAGE: "School opens" },
    ]);
  });

  test("is refused for an issue without a job", async () => {
    const id = await addIssue();

    for (const [action, body] of [
      ["deadline", { deadline: workingDay(9), reason: "Rain" }],
      ["deadline/pause", { reason: "Rain" }],
      ["deadline/resume", { reason: "Rain" }],
    ] as const) {
      expect((await act(id, action, body)).status).toBe(409);
    }
  });

  test("a new priority only suggests a deadline", async () => {
    const id = await addIssue();
    await assign(id, krishna);

    const saved = await act(id, "priority", {
      priority: "HIGH",
      suggestedPriority: "LOW",
      reason: "Bus route",
    });

    expect(saved.body.issue.job).toMatchObject({
      deadline: workingDay(7),
      suggestedDeadline: workingDay(2),
    });
    expect((await notified(krishna)).at(-1)).toMatchObject({
      EVENT_TYPE: "JOB_PRIORITY_CHANGED",
      MESSAGE: "Bus route",
    });
    expect((await load(id)).job.suggestedDeadline).toBe(workingDay(2));

    await act(id, "deadline", { deadline: workingDay(3), reason: "Bus route" });
    expect((await load(id)).job).toMatchObject({
      deadline: workingDay(3),
      suggestedDeadline: null,
    });
  });
});

describe("pausing", () => {
  test("stops the clock and moves the deadline afterwards", async () => {
    const id = await addIssue();
    await assign(id, krishna);

    const paused = await act(id, "deadline/pause", { reason: "Water pipe" });
    expect(paused.body.issue.job).toMatchObject({ isPaused: true });
    expect((await act(id, "deadline/pause", { reason: "x" })).status).toBe(409);
    expect(
      (await act(id, "deadline", { deadline: workingDay(9), reason: "x" }))
        .status,
    ).toBe(409);

    const pausedOn = daysFrom(today(), -14);
    const deadline = workingDay(4, pausedOn);
    await moveEvents(14, deadline);
    expect((await load(id)).job).toMatchObject({
      remainingDays: 4,
      isOverdue: false,
    });

    const resumed = await act(id, "deadline/resume", { reason: "Pipe fixed" });
    // Two weeks have twelve working days.
    expect(resumed.body.issue.job).toMatchObject({
      isPaused: false,
      deadline: workingDay(12, deadline),
      remainingDays: 4,
    });
    expect((await act(id, "deadline/resume", { reason: "x" })).status).toBe(
      409,
    );

    expect(await audit("DEADLINE")).toMatchObject([
      { ACTION: "DEADLINE_PAUSED", REASON: "Water pipe" },
      { ACTION: "DEADLINE_RESUMED", REASON: "Pipe fixed" },
    ]);
    expect((await notified(krishna)).slice(1)).toMatchObject([
      { EVENT_TYPE: "DEADLINE_PAUSED", MESSAGE: "Water pipe" },
      { EVENT_TYPE: "DEADLINE_RESUMED", MESSAGE: "Pipe fixed" },
    ]);
  });

  test("a job due today gets the next working day, an overdue job does not", async () => {
    const due = await addIssue();
    await assign(due, krishna, { deadline: today() });
    await act(due, "deadline/pause", { reason: "Rain" });
    await act(due, "deadline/resume", { reason: "Dry" });
    expect((await load(due)).job.deadline).toBe(workingDay(1));

    const late = await addIssue();
    await assign(late, krishna);
    const passed = daysFrom(today(), -3);
    await moveEvents(5, passed);
    expect((await load(late)).job.isOverdue).toBe(true);
    await act(late, "deadline/pause", { reason: "Rain" });
    await act(late, "deadline/resume", { reason: "Dry" });
    expect((await load(late)).job).toMatchObject({
      deadline: passed,
      isOverdue: true,
    });
  });
});

describe("reassigning", () => {
  test("keeps the old job in the history and starts a new clock", async () => {
    const id = await addIssue();
    await assign(id, krishna, { deadline: workingDay(2) });
    await act(id, "deadline", { deadline: workingDay(4), reason: "Rain" });

    const response = await reassign(id, warana);

    expect(response.status).toBe(201);
    expect(response.body.issue).toMatchObject({
      status: "ACKNOWLEDGED",
      job: {
        contractor: { companyName: "Warana Infra" },
        deadline: workingDay(7),
        events: [{ type: "STARTED" }],
      },
      earlierJobs: [
        {
          contractor: { companyName: "Krishna Roadworks" },
          deadline: workingDay(4),
          endReason: "Too much other work",
          endedAt: expect.any(String),
        },
      ],
    });
    expect(await count("deadline_events")).toBe(3);
    expect((await audit("JOB")).at(-1)).toMatchObject({
      ACTION: "JOB_REASSIGNED",
      OLD_VALUE: "Krishna Roadworks",
      NEW_VALUE: "Warana Infra",
      REASON: "Too much other work",
    });
    expect((await notified(krishna)).at(-1)).toMatchObject({
      EVENT_TYPE: "JOB_TAKEN_AWAY",
      MESSAGE: "Too much other work",
    });
    expect(await notified(warana)).toMatchObject([
      { EVENT_TYPE: "JOB_ASSIGNED" },
    ]);
  });

  test("needs a reason, a job and another contractor", async () => {
    const id = await addIssue();
    expect((await reassign(id, warana)).status).toBe(409);
    await assign(id, krishna);

    expect((await reassign(id, warana, { reason: " " })).status).toBe(400);
    expect((await reassign(id, krishna)).status).toBe(409);
    expect((await reassign(id, warana, { contractorId: 999999 })).status).toBe(
      409,
    );
    expect(await load(id)).toMatchObject({
      job: { contractor: { companyName: "Krishna Roadworks" } },
      earlierJobs: [],
    });
  });

  test("after work has started, the status stays IN_PROGRESS", async () => {
    const id = await addIssue();
    await assign(id, krishna);
    const start = (contractor: User) =>
      withTransaction((connection) =>
        changeStatus(connection, contractor, id, "IN_PROGRESS"),
      );
    await expect(start(warana)).rejects.toThrow("not assigned to you");
    await start(krishna);
    expect((await load(id)).job.startedAt).toEqual(expect.any(String));

    await reassign(id, warana);

    expect(await load(id)).toMatchObject({
      status: "IN_PROGRESS",
      job: { contractor: { companyName: "Warana Infra" }, startedAt: null },
      earlierJobs: [{ startedAt: expect.any(String) }],
    });
    expect((await get("/officer/assignments")).body.issues).toMatchObject([
      { id, status: "IN_PROGRESS" },
    ]);
  });
});

describe("closing an assigned issue", () => {
  test.each([
    ["reject", "The photo does not show a pothole"],
    ["link-duplicate", "Same hole"],
  ])("%s ends the job and tells the contractor", async (action, reason) => {
    const id = await addIssue();
    const mainIssueId = await addIssue();
    await assign(id, krishna);

    const response = await act(
      id,
      action,
      action === "reject"
        ? { reason: "NOT_A_POTHOLE" }
        : { mainIssueId, reason },
    );

    expect(response.status).toBe(200);
    expect(response.body.issue.closure).toMatchObject({ reason });
    expect(await ownJobs(krishna)).toEqual([]);
    expect(
      await query(
        "SELECT end_reason FROM assignments WHERE ended_at IS NOT NULL",
      ),
    ).toEqual([{ END_REASON: reason }]);
    expect((await audit("JOB")).at(-1)).toMatchObject({
      ACTION: "JOB_CANCELLED",
      ISSUE_ID: id,
      OLD_VALUE: "Krishna Roadworks",
      REASON: reason,
    });
    expect((await notified(krishna)).at(-1)).toEqual({
      EVENT_TYPE: "JOB_CANCELLED",
      ISSUE_ID: id,
      MESSAGE: reason,
    });
  });

  test("is refused once work has started", async () => {
    const id = await addIssue();
    const mainIssueId = await addIssue();
    await assign(id, krishna);
    await withTransaction((connection) =>
      changeStatus(connection, krishna, id, "IN_PROGRESS"),
    );

    for (const [action, body] of [
      ["reject", { reason: "NOT_A_POTHOLE" }],
      ["link-duplicate", { mainIssueId, reason: "Same" }],
    ] as const) {
      expect((await act(id, action, body)).status).toBe(409);
    }
    expect(await ownJobs(krishna)).toHaveLength(1);
    expect((await load(id)).closure).toBeNull();
  });
});

test("a contractor with open jobs cannot be deactivated", async () => {
  const { accessToken } = await createAndLogin(app, admin);
  const deactivate = () =>
    request(app)
      .patch(`/admin/contractors/${krishna.contractorId}`)
      .auth(accessToken, { type: "bearer" })
      .send({ isActive: false });
  const id = await addIssue();
  await assign(id, krishna);

  expect((await deactivate()).status).toBe(409);
  await reassign(id, warana);
  expect((await deactivate()).status).toBe(200);

  expect((await get("/officer/contractors")).body.contractors).toEqual([
    {
      id: warana.contractorId,
      companyName: "Warana Infra",
      contactPhone: null,
      openJobs: 1,
    },
  ]);
});

test("the list has unassigned issues first, then by priority", async () => {
  const assigned = await addIssue("HIGH");
  await assign(assigned, krishna);
  const low = await addIssue("LOW");
  const normal = await addIssue("NORMAL");
  const high = await addIssue("HIGH");
  await addIssue(null);
  await addIssue("HIGH", "REPORTED");

  const first = (await get("/officer/assignments?pageSize=3")).body;
  const second = (await get("/officer/assignments?pageSize=3&page=2")).body;

  expect(first.issues.map((issue: { id: number }) => issue.id)).toEqual([
    high,
    normal,
    low,
  ]);
  expect(first).toMatchObject({
    total: 4,
    priorityNames: { HIGH: "High" },
    issues: [{ job: null }, {}, {}],
  });
  expect(second.issues).toMatchObject([
    { id: assigned, job: { contractor: { companyName: "Krishna Roadworks" } } },
  ]);
});

describe("a contractor", () => {
  test("sees only the jobs of the own company", async () => {
    const first = await addIssue();
    const second = await addIssue();
    await assign(first, krishna, { instructions: "Use hot mix" });
    await assign(second, warana);

    const [job, ...others] = await ownJobs(krishna);
    const [otherJob] = await ownJobs(warana);

    expect(others).toEqual([]);
    expect(job).toMatchObject({
      issueId: first,
      priority: "NORMAL",
      instructions: "Use hot mix",
      deadline: workingDay(7),
    });
    expect(otherJob.issueId).toBe(second);
    const as = await tokenOf(krishna);
    expect(
      (await get(`/me/assignments/${job.id}`, as)).body.assignment,
    ).toEqual(job);
    for (const path of [otherJob.id, `${otherJob.id}/photo`, 999999]) {
      expect((await get(`/me/assignments/${path}`, as)).status).toBe(404);
    }
  });

  test("sees nothing about the citizens", async () => {
    await assign(await addIssue(), krishna);

    const text = JSON.stringify(await ownJobs(krishna));

    expect(text).not.toMatch(/reporter|support|Asha/i);
    expect(text).not.toContain(citizen.phone);
  });

  test("loses the job when it is reassigned", async () => {
    const id = await addIssue();
    await assign(id, krishna);
    const [job] = await ownJobs(krishna);
    const as = await tokenOf(krishna);
    await reassign(id, warana);

    expect(await ownJobs(krishna)).toEqual([]);
    expect((await get(`/me/assignments/${job.id}`, as)).status).toBe(404);
  });
});
