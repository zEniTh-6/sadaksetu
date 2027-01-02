import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app";
import { insertIssue } from "../src/db/issues";
import { closePool, query, timeBind, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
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
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const dayAgo = (days: number) => ago(days).toISOString().slice(0, 10);

interface Account {
  user: User;
  accessToken: string;
}

let app: Express;
let asha: Account;
let patil: Account;
let boss: Account;
let krishna: Account;
let warana: Account;

beforeAll(openTestDatabase);
afterAll(closePool);
beforeEach(async () => {
  await deleteTestData();
  app = createApp(config);
  asha = await createAndLogin(app, citizen);
  patil = await createAndLogin(app, officer);
  boss = await createAndLogin(app, admin);
  krishna = await addContractor("Krishna Roadworks", "9876543230");
  warana = await addContractor("Warana Infra", "9876543231");
});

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

type Binds = Record<string, string | number | Date | null>;

function change(sql: string, binds: Binds) {
  const typed = Object.entries(binds).map(([name, value]) => [
    name,
    value instanceof Date ? timeBind(value) : value,
  ]);
  return withTransaction((connection) =>
    connection.execute(sql, Object.fromEntries(typed)),
  );
}
const lastId = async (table: string) =>
  (await query<{ ID: number }>(`SELECT MAX(id) AS id FROM ${table}`))[0].ID;

async function addIssue(
  status: "REPORTED" | "ACKNOWLEDGED" | "RESOLVED",
  createdAt = ago(1),
): Promise<number> {
  const id = await withTransaction((connection) =>
    insertIssue(connection, {
      reporterId: asha.user.id,
      status,
      description: "Deep pothole",
      ...PLACE,
    }),
  );
  await change(
    "UPDATE issues SET priority = 'NORMAL', created_at = :at WHERE id = :id",
    { id, at: createdAt },
  );
  return id;
}

interface JobOptions {
  who?: Account;
  issueId?: number;
  approvedDaysAgo?: number;
  isOnTime?: boolean;
}

// An approved job, as the whole workflow leaves it in the database.
async function addApproved({
  who = krishna,
  issueId,
  approvedDaysAgo = 200,
  isOnTime = true,
}: JobOptions = {}) {
  const id = issueId ?? (await addIssue("RESOLVED", ago(approvedDaysAgo + 20)));
  const jobId = await addAssignment(id, who, {
    startedDaysAgo: approvedDaysAgo + 10,
    deadline: dayAgo(approvedDaysAgo + 3),
    endedDaysAgo: approvedDaysAgo,
    endReason: "The repair was approved",
  });
  await change(
    `UPDATE assignments SET completed_at = :at, is_on_time = :on_time
     WHERE id = :id`,
    { id: jobId, at: ago(approvedDaysAgo + 2), on_time: isOnTime ? 1 : 0 },
  );
  await change(
    `INSERT INTO repair_submissions (issue_id, assignment_id, repair_round,
       work_date, state, is_location_missing, submitted_by, decided_by,
       decided_at, created_at)
     VALUES (:issue_id, :job_id, 1, SYSDATE, 'APPROVED', 0, :who, :admin, :at, :at)`,
    {
      issue_id: id,
      job_id: jobId,
      who: who.user.id,
      admin: boss.user.id,
      at: ago(approvedDaysAgo),
    },
  );
  return {
    issueId: id,
    jobId,
    submissionId: await lastId("repair_submissions"),
  };
}

async function addAssignment(
  issueId: number,
  who: Account,
  {
    startedDaysAgo,
    deadline,
    endedDaysAgo,
    endReason,
  }: {
    startedDaysAgo: number;
    deadline: string;
    endedDaysAgo?: number;
    endReason?: string;
  },
): Promise<number> {
  await change(
    `INSERT INTO assignments (issue_id, contractor_id, assigned_by, officer_id,
       repair_round, default_deadline_on, created_at, ended_at, end_reason)
     VALUES (:issue_id, :contractor_id, :officer, :officer, 1,
       TO_DATE(:deadline, 'YYYY-MM-DD'), :at, :ended_at, :end_reason)`,
    {
      issue_id: issueId,
      contractor_id: who.user.contractorId!,
      officer: patil.user.id,
      deadline,
      at: ago(startedDaysAgo),
      ended_at: endedDaysAgo === undefined ? null : ago(endedDaysAgo),
      end_reason: endReason ?? null,
    },
  );
  const id = await lastId("assignments");
  await addEvent(id, "STARTED", startedDaysAgo, deadline);
  return id;
}

const addEvent = (
  jobId: number,
  type: string,
  daysAgo: number,
  deadline: string,
  cause: string | null = null,
) =>
  change(
    `INSERT INTO deadline_events (assignment_id, event_type, deadline_on,
       pause_cause, reason, created_by, created_at)
     VALUES (:job_id, :type, TO_DATE(:deadline, 'YYYY-MM-DD'), :cause, 'Rain',
       :officer, :at)`,
    {
      job_id: jobId,
      type,
      deadline,
      cause,
      officer: patil.user.id,
      at: ago(daysAgo),
    },
  );

// A new report near an earlier repair, as the worker marks it.
async function addRecurring(
  relatedIssueId: number,
  status: "REPORTED" | "ACKNOWLEDGED" = "ACKNOWLEDGED",
  daysAgo = 150,
): Promise<number> {
  const id = await addIssue(status, ago(daysAgo));
  await change(
    `INSERT INTO issue_flags (issue_id, flag_type, raised_source, reason,
                              related_issue_id, created_at)
     VALUES (:id, 'RECURRING', 'SYSTEM', 'Repaired before', :related, SYSTIMESTAMP)`,
    { id, related: relatedIssueId },
  );
  return id;
}

const recordCause = (
  issueId: number,
  cause = "POOR_REPAIR",
  reason = "The filling sank",
  who = patil,
) =>
  post(`/officer/issues/${issueId}/recurrence-cause`, who).send({
    cause,
    reason,
  });

async function recordOf(who = krishna, by = boss) {
  const { contractorId } = who.user;
  const role = by === boss ? "admin" : "officer";
  const response = await get(`/${role}/contractors/${contractorId}/record`, by);
  expect(response.status).toBe(200);
  return response.body.record;
}
const heldOf = async (who = krishna) => (await recordOf(who)).figures.held;

describe("the cause of a recurrence", () => {
  test("counts against the contractor only if it was poor repair", async () => {
    const { issueId } = await addApproved();
    const again = await addRecurring(issueId);
    expect(await heldOf()).toMatchObject({
      held: 0,
      total: 0,
      unknownCause: 1,
    });

    const saved = await recordCause(again, "UTILITY_WORK", "A new water pipe");

    expect(saved.status).toBe(201);
    expect(await heldOf()).toMatchObject({
      total: 0,
      otherCause: 1,
      unknownCause: 0,
    });
    const corrected = await post(
      `/admin/causes/recurrence/${again}`,
      boss,
    ).send({ cause: "POOR_REPAIR", reason: "The pipe is on the other side" });
    expect(corrected.status).toBe(204);
    expect(await heldOf()).toMatchObject({ total: 1, held: 0, otherCause: 0 });
    expect(await auditRows("CAUSE_RECORDED")).toMatchObject([
      { ACTOR_ROLE: "OFFICER", OLD_VALUE: null, NEW_VALUE: "UTILITY_WORK" },
    ]);
    expect(await auditRows("CAUSE_CORRECTED")).toMatchObject([
      {
        ACTOR_ROLE: "ADMIN",
        OLD_VALUE: "UTILITY_WORK",
        NEW_VALUE: "POOR_REPAIR",
      },
    ]);
  });

  test("is ignored unless the new report is accepted", async () => {
    const { issueId } = await addApproved();
    const again = await addRecurring(issueId, "REPORTED");
    await recordCause(again).expect(201);
    expect(await heldOf()).toMatchObject({ total: 1, held: 1 });

    await post(`/officer/issues/${again}/accept`, patil).expect(200);
    expect(await heldOf()).toMatchObject({ total: 1, held: 0 });

    for (const type of ["REJECTED", "WITHDRAWN", "DUPLICATE"]) {
      await change(
        `UPDATE issues SET closure_type = :type, closure_reason = 'x',
                closed_by = :who, closed_at = SYSTIMESTAMP WHERE id = :id`,
        { id: again, type, who: patil.user.id },
      );
      expect(await heldOf()).toMatchObject({ total: 1, held: 1 });
    }
  });

  const clearFlag = (issueId: number) =>
    change(
      `UPDATE issue_flags SET cleared_source = 'USER', cleared_by = :who,
              clear_reason = 'Looked at it', cleared_at = SYSTIMESTAMP
       WHERE issue_id = :id`,
      { id: issueId, who: patil.user.id },
    );

  test("a cleared flag without a cause was no recurrence", async () => {
    const { issueId } = await addApproved();
    const again = await addRecurring(issueId);
    await clearFlag(again);
    expect(await heldOf()).toMatchObject({ held: 1, total: 1 });
    expect((await recordCause(again)).status).toBe(409);
  });

  test("a recorded cause stays after the flag was cleared", async () => {
    const { issueId } = await addApproved();
    const again = await addRecurring(issueId);
    await recordCause(again).expect(201);
    await clearFlag(again);
    expect(await heldOf()).toMatchObject({ held: 0, total: 1 });

    await post(`/admin/causes/recurrence/${again}`, boss)
      .send({ cause: "DRAINAGE", reason: "The drain was blocked" })
      .expect(204);
    expect(await heldOf()).toMatchObject({ total: 0, otherCause: 1 });
  });

  test("counts for the last approved repair before the report", async () => {
    const { issueId } = await addApproved({
      who: warana,
      approvedDaysAgo: 300,
    });
    // Warana had the job again and lost it, and Krishna repaired it.
    await addAssignment(issueId, warana, {
      startedDaysAgo: 260,
      deadline: dayAgo(200),
      endedDaysAgo: 250,
      endReason: "No progress",
    });
    await addApproved({ issueId, approvedDaysAgo: 200 });
    const again = await addRecurring(issueId, "ACKNOWLEDGED", 150);
    await recordCause(again).expect(201);

    expect(await heldOf(krishna)).toMatchObject({ total: 1, held: 0 });
    expect(await heldOf(warana)).toMatchObject({ total: 1, held: 1 });
  });

  test("is recorded once by an Officer, with a reason", async () => {
    const { issueId } = await addApproved();
    const again = await addRecurring(issueId);
    for (const body of [
      { cause: "POOR_REPAIR" },
      { cause: "POOR_REPAIR", reason: " " },
      { cause: "BAD_LUCK", reason: "x" },
    ]) {
      const response = await post(
        `/officer/issues/${again}/recurrence-cause`,
        patil,
      ).send(body);
      expect(response.status).toBe(400);
    }
    await recordCause(again).expect(201);
    const second = await recordCause(again, "DRAINAGE");
    expect(second.status).toBe(409);
    expect(second.body.error.message).toMatch(/Admin can correct/);
    const { issue } = (await get(`/officer/issues/${again}`, patil)).body;
    expect(issue.recurrence.cause).toMatchObject({
      cause: "POOR_REPAIR",
      reason: "The filling sank",
      recordedBy: patil.user.fullName,
    });

    const clear = await addIssue("ACKNOWLEDGED");
    expect((await recordCause(clear)).status).toBe(409);
    for (const who of [krishna, asha]) {
      expect((await recordCause(again, undefined, undefined, who)).status).toBe(
        403,
      );
    }
    expect(
      (await post(`/admin/causes/recurrence/${again}`, patil).send({})).status,
    ).toBe(403);
  });
});

describe("an upheld dispute", () => {
  async function addUpheld(decision = "NEW_ASSIGNMENT"): Promise<number> {
    const { issueId, submissionId } = await addApproved();
    await change(
      `INSERT INTO disputes (issue_id, repair_round, submission_id, decision,
         decision_reason, decided_by, decided_at, created_at)
       VALUES (:issue_id, 1, :submission_id, :decision, 'Broken', :who, :at, :at)`,
      {
        issue_id: issueId,
        submission_id: submissionId,
        decision,
        who: boss.user.id,
        at: ago(190),
      },
    );
    return lastId("disputes");
  }

  test("from before this feature has no cause, until an Admin adds one", async () => {
    const id = await addUpheld();
    expect((await recordOf()).figures).toMatchObject({
      disputes: { poorRepair: 0, unknownCause: 1 },
      held: { total: 0, unknownCause: 1 },
    });

    await post(`/admin/causes/dispute/${id}`, boss)
      .send({ cause: "POOR_REPAIR", reason: "The edge was open" })
      .expect(204);

    expect((await recordOf()).figures).toMatchObject({
      disputes: { poorRepair: 1, unknownCause: 0 },
      held: { total: 1, held: 0 },
    });
  });

  test("that was dismissed does not count and takes no cause", async () => {
    const id = await addUpheld("DISMISSED");
    expect((await recordOf()).figures).toMatchObject({
      disputes: { poorRepair: 0, unknownCause: 0 },
      held: { held: 1 },
    });
    const refused = await post(`/admin/causes/dispute/${id}`, boss).send({
      cause: "POOR_REPAIR",
      reason: "x",
    });
    expect(refused.status).toBe(409);
  });
});

describe("the period", () => {
  test("goes by the approval", async () => {
    await addApproved({ approvedDaysAgo: 360 });
    await addApproved({ approvedDaysAgo: 370 });
    const { figures, approved } = await recordOf();
    expect(figures.onTime.total).toBe(1);
    expect(approved).toHaveLength(1);
  });

  test("of the recurrence setting decides what is too early", async () => {
    await addApproved({ approvedDaysAgo: 80 });
    expect(await heldOf()).toMatchObject({ held: 0, tooEarly: 1 });
    app = createApp({
      ...config,
      reports: {
        ...config.reports,
        recurrence: { ...config.reports.recurrence, windowDays: 60 },
      },
    });
    expect(await heldOf()).toMatchObject({ held: 1, tooEarly: 0 });
  });
});

test("late only because SMKC was checking is not late", async () => {
  // is_on_time is worked out at the approval, with the pauses taken out.
  await addApproved({ approvedDaysAgo: 100 });
  const { jobId } = await addApproved({ approvedDaysAgo: 110 });
  await addEvent(jobId, "EXTENDED", 115, dayAgo(112));
  await addApproved({ approvedDaysAgo: 120, isOnTime: false });
  const { figures, approved } = await recordOf();
  expect(figures.onTime).toMatchObject({
    total: 3,
    onTime: 2,
    afterExtension: 1,
    isEnough: false,
  });
  expect(approved[0]).toMatchObject({ isOnTime: true });
  expect(Date.parse(approved[0].approvedAt)).toBeGreaterThan(
    Date.parse(approved[0].deadline) + DAY,
  );
});

test("jobs that were sent back have the reason", async () => {
  const { issueId, jobId } = await addApproved();
  const reject = async (finding: string) => {
    await change(
      `INSERT INTO repair_submissions (issue_id, assignment_id, repair_round,
         work_date, state, is_location_missing, submitted_by, decided_by,
         decided_at, decision_reason, created_at)
       VALUES (:issue_id, :job_id, 1, SYSDATE, 'REJECTED', 0, :who, :admin,
         :at, 'Edges are open', :at)`,
      {
        issue_id: issueId,
        job_id: jobId,
        who: krishna.user.id,
        admin: boss.user.id,
        at: ago(205),
      },
    );
    const submissionId = await lastId("repair_submissions");
    await change(
      `INSERT INTO site_inspections (issue_id, inspection_type, submission_id,
         officer_id, finding, is_far_away, is_location_missing, finished_at,
         created_at)
       VALUES (:issue_id, 'REPAIR_VERIFY', :submission_id, :officer, :finding,
         0, 0, :at, :at)`,
      {
        issue_id: issueId,
        submission_id: submissionId,
        officer: patil.user.id,
        finding,
        at: ago(206),
      },
    );
    await change(
      `UPDATE repair_submissions SET decided_visit_id = :visit_id
       WHERE id = :id`,
      { id: submissionId, visit_id: await lastId("site_inspections") },
    );
  };
  await reject("NOT_REPAIRED");
  await reject("NOT_REPAIRED");
  await reject("PARTLY_REPAIRED");

  const { figures, approved } = await recordOf();
  expect(figures.sentBack).toMatchObject({
    jobs: 1,
    notRepaired: 1,
    partlyRepaired: 1,
  });
  expect(approved[0].rejections).toMatchObject([
    { isPartlyRepaired: false, reason: "Edges are open" },
    { isPartlyRepaired: false },
    { isPartlyRepaired: true },
  ]);
});

describe("open and lost jobs", () => {
  test("open jobs say how many are overdue, and not while paused", async () => {
    const add = async (deadline: string) =>
      addAssignment(await addIssue("ACKNOWLEDGED"), krishna, {
        startedDaysAgo: 20,
        deadline,
      });
    await add(dayAgo(-5));
    await add(dayAgo(5));
    const paused = await add(dayAgo(5));
    await addEvent(paused, "PAUSED", 8, dayAgo(5), "OFFICER");

    const { figures, open } = await recordOf();
    expect(figures.openJobs).toEqual({ total: 3, overdue: 1 });
    expect(open).toHaveLength(3);
  });

  test("a job counts as taken away late only if the clock ran past the deadline", async () => {
    const lose = async (endedDaysAgo: number, deadline: string) =>
      addAssignment(await addIssue("ACKNOWLEDGED"), krishna, {
        startedDaysAgo: endedDaysAgo + 20,
        deadline,
        endedDaysAgo,
        endReason: "No progress",
      });
    const late = await lose(30, dayAgo(35));
    await lose(30, dayAgo(25));
    const paused = await lose(30, dayAgo(35));
    await addEvent(paused, "PAUSED", 40, dayAgo(35), "OFFICER");
    await lose(400, dayAgo(405));
    const cancelled = await lose(30, dayAgo(35));
    await change(
      `INSERT INTO audit_log (actor_id, actor_role, action, entity_type,
                              entity_id, issue_id, created_at)
       SELECT :who, 'OFFICER', 'JOB_CANCELLED', 'ASSIGNMENT', a.id, a.issue_id,
              SYSTIMESTAMP FROM assignments a WHERE a.id = :id`,
      { id: cancelled, who: patil.user.id },
    );

    const { figures, takenAwayLate } = await recordOf();
    expect(figures.takenAwayLate).toBe(1);
    const [{ ISSUE_ID }] = await query<{ ISSUE_ID: number }>(
      "SELECT issue_id FROM assignments WHERE id = :id",
      { id: late },
    );
    expect(takenAwayLate).toMatchObject([
      { issueId: ISSUE_ID, reason: "No progress", deadline: dayAgo(35) },
    ]);
    expect(figures.onTime.total).toBe(0);
  });
});

describe("choosing a contractor", () => {
  test("shows the figures in the order of the names, and blocks nobody", async () => {
    const { issueId } = await addApproved({ isOnTime: false });
    await recordCause(await addRecurring(issueId)).expect(201);

    const { contractors } = (await get("/officer/contractors", patil)).body;

    expect(
      contractors.map(
        ({ companyName }: { companyName: string }) => companyName,
      ),
    ).toEqual(["Krishna Roadworks", "Warana Infra"]);
    expect(contractors[0].figures).toMatchObject({
      onTime: { total: 1, onTime: 0, isEnough: false },
      held: { total: 1, held: 0 },
    });
    expect(contractors[1].figures.onTime.total).toBe(0);

    const id = await addIssue("ACKNOWLEDGED");
    const assigned = await post(`/officer/issues/${id}/assign`, patil).send({
      contractorId: krishna.user.contractorId,
      deadline: dayAgo(-10),
    });
    expect(assigned.status).toBe(201);
    expect(await auditRows("JOB_ASSIGNED")).toHaveLength(1);
  });

  test("the record names the issues, and what an Admin can correct", async () => {
    const { issueId } = await addApproved();
    const again = await addRecurring(issueId);
    const { approved, contractor } = await recordOf(krishna, patil);
    expect(contractor.companyName).toBe("Krishna Roadworks");
    expect(approved).toMatchObject([
      {
        issueId,
        outcome: "UNKNOWN",
        returns: [
          {
            type: "RECURRENCE",
            aboutId: again,
            newReference: `SMKC-${String(again).padStart(6, "0")}`,
            cause: null,
          },
        ],
      },
    ]);
  });
});

describe("the contractor", () => {
  test("sees the own record, with the cause and its reason", async () => {
    const { issueId } = await addApproved();
    const again = await addRecurring(issueId);
    await recordCause(again).expect(201);
    await addApproved({ who: warana });

    const response = await get("/contractor/record", krishna);

    expect(response.status).toBe(200);
    const { record } = response.body;
    const reference = `SMKC-${String(issueId).padStart(6, "0")}`;
    expect(record.approved).toHaveLength(1);
    expect(record.approved[0]).toMatchObject({
      reference,
      returns: [
        {
          type: "RECURRENCE",
          cause: "POOR_REPAIR",
          reason: "The filling sank",
        },
      ],
    });
    expect(response.text).not.toMatch(
      /issueId|aboutId|newReference|Warana|Kulkarni|Asha|photo/,
    );
    expect(response.text).not.toContain(
      `SMKC-${String(again).padStart(6, "0")}`,
    );
  });

  test("sees only the reference, dates and reason of a lost job", async () => {
    await addAssignment(await addIssue("ACKNOWLEDGED"), krishna, {
      startedDaysAgo: 40,
      deadline: dayAgo(35),
      endedDaysAgo: 30,
      endReason: "No progress",
    });
    const { record } = (await get("/contractor/record", krishna)).body;
    expect(record.takenAwayLate).toEqual([
      {
        reference: expect.stringMatching(/^SMKC-/),
        deadline: dayAgo(35),
        endedAt: expect.any(String),
        reason: "No progress",
      },
    ]);
  });

  test("cannot see the record of another contractor", async () => {
    const path = `contractors/${warana.user.contractorId}/record`;
    for (const role of ["officer", "admin"]) {
      expect((await get(`/${role}/${path}`, krishna)).status).toBe(403);
      expect((await get(`/${role}/${path}`, asha)).status).toBe(403);
    }
    expect((await get("/contractor/record", asha)).status).toBe(403);
    const { record } = (await get("/contractor/record", warana)).body;
    expect(record.contractor.companyName).toBe("Warana Infra");
    expect((await get("/admin/contractors/99999/record", boss)).status).toBe(
      404,
    );
  });
});
