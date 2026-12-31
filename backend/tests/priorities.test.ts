import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import * as auditLog from "../src/db/auditLog";
import { insertIssue, insertStatusChange } from "../src/db/issues";
import { closePool, query, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import type { IssueStatus } from "../src/domain/issueStatus";
import { admin, citizen, createAndLogin, login, officer } from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";

const PLAIN = { latitude: 16.8524, longitude: 74.5815 };
// In data/sensitive-places.geojson.
const SCHOOL = { latitude: 16.862, longitude: 74.572 };

let app: Express;
let token: string;
let officerId: number;
let asha: User;

beforeAll(openTestDatabase);
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(loadTestConfig());
  const staff = await createAndLogin(app, officer);
  token = staff.accessToken;
  officerId = staff.user.id;
  asha = await createAccount(citizen, "SYSTEM");
  await setAccountAge(asha.id, 100);
});

afterEach(() => jest.restoreAllMocks());

async function addIssue(
  place = PLAIN,
  status: IssueStatus = "ACKNOWLEDGED",
  reporter = asha,
): Promise<number> {
  return withTransaction(async (connection) => {
    const issueId = await insertIssue(connection, {
      reporterId: reporter.id,
      status,
      description: "Deep pothole",
      ...place,
    });
    await insertStatusChange(connection, {
      issueId,
      to: status,
      actor: reporter,
    });
    return issueId;
  });
}

function change(sql: string, binds: Record<string, string | number> = {}) {
  return withTransaction((connection) => connection.execute(sql, binds));
}

function setAccountAge(userId: number, days: number) {
  return change(
    `UPDATE users SET created_at = SYSTIMESTAMP - NUMTODSINTERVAL(:days, 'DAY')
     WHERE id = :id`,
    { id: userId, days },
  );
}

async function addPerson(phone: string, accountDays: number): Promise<User> {
  const user = await createAccount({ ...citizen, phone }, "SYSTEM");
  await setAccountAge(user.id, accountDays);
  return user;
}

function support(issueId: number, userId: number, daysAgo = 0) {
  return change(
    `INSERT INTO issue_supports (issue_id, user_id, created_at)
     VALUES (:issue_id, :user_id,
             SYSTIMESTAMP - NUMTODSINTERVAL(:days, 'DAY'))`,
    { issue_id: issueId, user_id: userId, days: daysAgo },
  );
}

function addFlag(issueId: number, type: string) {
  return change(
    `INSERT INTO issue_flags (issue_id, flag_type, raised_source, reason, created_at)
     VALUES (:issue_id, :type, 'SYSTEM', 'Test', SYSTIMESTAMP)`,
    { issue_id: issueId, type },
  );
}

function get(path: string, as = token) {
  return request(app).get(path).auth(as, { type: "bearer" });
}

function choose(
  issueId: number,
  priority: string,
  suggestedPriority: string,
  reason?: string,
) {
  return request(app)
    .post(`/officer/issues/${issueId}/priority`)
    .auth(token, { type: "bearer" })
    .send({ priority, suggestedPriority, reason });
}

async function suggestionFor(issueId: number) {
  const response = await get(`/officer/issues/${issueId}/priority`);
  expect(response.status).toBe(200);
  return response.body.issue.suggestion;
}

async function supporters(issueId: number) {
  const { factors } = await suggestionFor(issueId);
  return factors.find((found: { type: string }) => found.type === "SUPPORTERS");
}

function decisions() {
  return query(
    `SELECT issue_id, suggested_priority, score, priority, reason, decided_by
     FROM priority_decisions ORDER BY id`,
  );
}

async function storedSuggestion() {
  const [row] = await query<{ TEXT: string }>(
    "SELECT DBMS_LOB.SUBSTR(suggestion, 4000, 1) AS text FROM priority_decisions",
  );
  return JSON.parse(row.TEXT);
}

function audit() {
  return query(
    `SELECT a.actor_role, a.action, a.entity_type, a.issue_id, a.old_value,
            a.new_value, a.reason
     FROM audit_log a JOIN priority_decisions d ON d.id = a.entity_id
     WHERE a.actor_id = :id AND a.action LIKE 'PRIORITY%' ORDER BY a.id`,
    { id: officerId },
  );
}

async function savedPriority(issueId: number) {
  const [row] = await query<{ PRIORITY: string | null }>(
    "SELECT priority FROM issues WHERE id = :id",
    { id: issueId },
  );
  return row.PRIORITY;
}

async function expectNothingSaved(issueId: number) {
  expect(await savedPriority(issueId)).toBeNull();
  expect(await decisions()).toEqual([]);
  expect(await audit()).toEqual([]);
}

test("only officers may see and set priorities", async () => {
  const id = await addIssue();
  const { accessToken } = await login(app, citizen.phone);
  const supervisor = await createAndLogin(app, admin);

  for (const [method, path] of [
    ["get", "/officer/priorities"],
    ["get", `/officer/issues/${id}/priority`],
    ["post", `/officer/issues/${id}/priority`],
  ] as const) {
    expect((await request(app)[method](path)).status).toBe(401);
    for (const as of [accessToken, supervisor.accessToken]) {
      const call = request(app)[method](path);
      expect((await call.auth(as, { type: "bearer" })).status).toBe(403);
    }
  }
});

describe("GET /officer/priorities", () => {
  test("lists ACKNOWLEDGED issues, those without a priority first", async () => {
    const done = await addIssue();
    const first = await addIssue(SCHOOL);
    const second = await addIssue();
    await addIssue(PLAIN, "REPORTED");
    await addIssue(PLAIN, "IN_PROGRESS");
    const closed = await addIssue();
    await request(app)
      .post(`/officer/issues/${closed}/reject`)
      .auth(token, { type: "bearer" })
      .send({ reason: "NOT_A_POTHOLE" });
    expect((await choose(done, "LOW", "LOW")).status).toBe(200);

    const { body } = await get("/officer/priorities?pageSize=2");

    expect(body).toMatchObject({
      total: 3,
      priorityNames: { HIGH: "High", NORMAL: "Normal", LOW: "Low" },
      issues: [
        {
          id: first,
          priority: null,
          suggestion: { priority: "NORMAL", usesPlaceholder: true },
        },
        { id: second, suggestion: { priority: "LOW" } },
      ],
    });
    expect(
      (await get("/officer/priorities?pageSize=2&page=2")).body.issues,
    ).toMatchObject([{ id: done, priority: "LOW" }]);
  });

  test("answers with an empty list", async () => {
    expect((await get("/officer/priorities")).body).toMatchObject({
      issues: [],
      total: 0,
    });
  });
});

describe("support", () => {
  test("200 supports from accounts of today do not make it HIGH", async () => {
    const id = await addIssue();
    await change(
      `INSERT INTO users (role, full_name, phone, password_hash, is_active, created_at)
       SELECT 'CITIZEN', 'New person', TO_CHAR(8000000000 + LEVEL), 'x', 1, SYSTIMESTAMP
       FROM dual CONNECT BY LEVEL <= 200`,
    );
    await change(
      `INSERT INTO issue_supports (issue_id, user_id, created_at)
       SELECT :issue_id, id, SYSTIMESTAMP FROM users WHERE full_name = 'New person'`,
      { issue_id: id },
    );

    const suggestion = await suggestionFor(id);

    expect(suggestion.priority).toBe("LOW");
    expect(await supporters(id)).toMatchObject({
      value: {
        people: 201,
        newAccounts: 200,
        counted: 6,
        isLowDiversity: true,
      },
      points: 7.5,
    });
  });

  test("an account stays new for the support it gave when it was new", async () => {
    const id = await addIssue();
    const sunil = await addPerson("9876543220", 20);
    const priya = await addPerson("9876543221", 20);
    await support(id, sunil.id, 18);
    await support(id, priya.id, 1);

    expect((await supporters(id)).value).toMatchObject({
      people: 3,
      newAccounts: 1,
    });
  });

  test("counts each person once across linked duplicates", async () => {
    const main = await addIssue();
    const sunil = await addPerson("9876543220", 100);
    const priya = await addPerson("9876543221", 100);
    const duplicate = await addIssue(PLAIN, "ACKNOWLEDGED", sunil);
    await support(main, priya.id, 3.5);
    await support(duplicate, priya.id);
    await support(duplicate, asha.id);
    const linked = await request(app)
      .post(`/officer/issues/${duplicate}/link-duplicate`)
      .auth(token, { type: "bearer" })
      .send({ mainIssueId: main, reason: "Same" });
    expect(linked.status).toBe(200);

    const { factors } = await suggestionFor(main);

    // Asha and Sunil reported it, Priya supports it.
    expect(factors[1].value).toMatchObject({ people: 3, counted: 3 });
    expect(factors[2]).toMatchObject({ value: { days: 3.5 }, points: 7.5 });
  });
});

describe("POST /officer/issues/:id/priority", () => {
  test("saves the suggestion with its factors and writes the audit log", async () => {
    const id = await addIssue(SCHOOL);
    await addFlag(id, "RECURRING");
    const suggestion = await suggestionFor(id);
    expect(suggestion).toMatchObject({ priority: "HIGH", score: 51.3 });

    const response = await choose(id, "HIGH", "HIGH");

    expect(response.status).toBe(200);
    expect(response.body.issue).toMatchObject({ id, priority: "HIGH" });
    expect(await savedPriority(id)).toBe("HIGH");
    expect(await decisions()).toEqual([
      {
        ISSUE_ID: id,
        SUGGESTED_PRIORITY: "HIGH",
        SCORE: 51.3,
        PRIORITY: "HIGH",
        REASON: null,
        DECIDED_BY: officerId,
      },
    ]);
    expect(await storedSuggestion()).toEqual(suggestion);
    expect(await audit()).toEqual([
      {
        ACTOR_ROLE: "OFFICER",
        ACTION: "PRIORITY_SET",
        ENTITY_TYPE: "PRIORITY_DECISION",
        ISSUE_ID: id,
        OLD_VALUE: null,
        NEW_VALUE: "HIGH",
        REASON: null,
      },
    ]);
  });

  test("refuses another priority than suggested without a reason", async () => {
    const id = await addIssue();

    for (const reason of [undefined, "", "   "]) {
      const response = await choose(id, "HIGH", "LOW", reason);
      expect(response.status).toBe(400);
      expect(response.body.error.message).toMatch(/Give a reason/);
    }
    await expectNothingSaved(id);
  });

  test("saves another priority with a reason", async () => {
    const id = await addIssue();

    expect((await choose(id, "HIGH", "LOW", " Bus route ")).status).toBe(200);

    expect(await decisions()).toMatchObject([
      { SUGGESTED_PRIORITY: "LOW", PRIORITY: "HIGH", REASON: "Bus route" },
    ]);
    expect(await audit()).toMatchObject([
      { ACTION: "PRIORITY_SET", NEW_VALUE: "HIGH", REASON: "Bus route" },
    ]);
  });

  test("every change needs a reason and gets its own audit entry", async () => {
    const id = await addIssue();
    await choose(id, "HIGH", "LOW", "Bus route");

    expect((await choose(id, "HIGH", "LOW", "Again")).status).toBe(409);
    const back = await choose(id, "LOW", "LOW");
    expect(back.status).toBe(400);
    expect(back.body.error.message).toMatch(/already has the priority High/);
    expect((await choose(id, "LOW", "LOW", "Road closed")).status).toBe(200);

    expect(await decisions()).toHaveLength(2);
    expect(await audit()).toMatchObject([
      { ACTION: "PRIORITY_SET", OLD_VALUE: null, NEW_VALUE: "HIGH" },
      {
        ACTION: "PRIORITY_CHANGED",
        OLD_VALUE: "HIGH",
        NEW_VALUE: "LOW",
        REASON: "Road closed",
      },
    ]);
  });

  test("saves nothing if the audit entry fails", async () => {
    const id = await addIssue();
    jest.spyOn(console, "error").mockImplementation();
    jest
      .spyOn(auditLog, "insertAuditEntry")
      .mockRejectedValue(new Error("audit log is full"));

    expect((await choose(id, "LOW", "LOW")).status).toBe(500);

    await expectNothingSaved(id);
  });

  test("refuses when the suggested level changed in the meantime", async () => {
    const id = await addIssue(SCHOOL);
    expect((await suggestionFor(id)).priority).toBe("NORMAL");
    await addFlag(id, "RECURRING");

    const response = await choose(id, "NORMAL", "NORMAL");

    expect(response.status).toBe(409);
    expect(response.body.error).toEqual({
      code: "SUGGESTION_CHANGED",
      message: expect.stringMatching(/from Normal to High/),
    });
    await expectNothingSaved(id);
  });

  test("saves when only the points changed, with the new points", async () => {
    const id = await addIssue();
    const before = await suggestionFor(id);
    await support(id, (await addPerson("9876543220", 100)).id);

    expect((await choose(id, "LOW", before.priority)).status).toBe(200);

    const stored = await storedSuggestion();
    expect(stored.score).toBeGreaterThan(before.score);
    expect(stored.factors[1].value.people).toBe(2);
  });

  test("of two officers at once, only one saves", async () => {
    const id = await addIssue();

    const statuses = (
      await Promise.all([choose(id, "LOW", "LOW"), choose(id, "LOW", "LOW")])
    ).map((response) => response.status);

    expect(statuses.sort()).toEqual([200, 409]);
    expect(await audit()).toHaveLength(1);
  });

  test("refuses issues that are not ACKNOWLEDGED, or closed", async () => {
    const rejected = await addIssue();
    await request(app)
      .post(`/officer/issues/${rejected}/reject`)
      .auth(token, { type: "bearer" })
      .send({ reason: "NOT_A_POTHOLE" });

    for (const id of [
      await addIssue(PLAIN, "REPORTED"),
      await addIssue(PLAIN, "IN_PROGRESS"),
      rejected,
    ]) {
      expect((await choose(id, "LOW", "LOW")).status).toBe(409);
      expect((await get(`/officer/issues/${id}/priority`)).status).toBe(404);
      expect(await savedPriority(id)).toBeNull();
    }
    expect((await choose(999999999, "LOW", "LOW")).status).toBe(404);
  });

  test("refuses invalid input", async () => {
    const id = await addIssue();

    for (const body of [
      {},
      { priority: "URGENT", suggestedPriority: "LOW" },
      { priority: "LOW" },
      { priority: "HIGH", suggestedPriority: "LOW", reason: "a".repeat(1001) },
      { priority: "LOW", suggestedPriority: "LOW", score: 1 },
    ]) {
      const response = await request(app)
        .post(`/officer/issues/${id}/priority`)
        .auth(token, { type: "bearer" })
        .send(body);
      expect(response.status).toBe(400);
    }
  });

  test("uses the minimum and the names from the settings", async () => {
    const config = loadTestConfig();
    config.priority.sensitiveMinimum = "HIGH";
    config.priority.names.HIGH = "Urgent";
    app = createApp(config);
    const id = await addIssue(SCHOOL);

    expect(await suggestionFor(id)).toMatchObject({
      priority: "HIGH",
      isRaisedToMinimum: true,
    });
    const response = await choose(id, "LOW", "NORMAL", "Quiet");
    expect(response.body.error.message).toMatch(/from Normal to Urgent/);
  });
});
