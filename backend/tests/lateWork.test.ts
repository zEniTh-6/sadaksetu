import { randomUUID } from "node:crypto";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import type { Config } from "../src/config";
import { insertIssue } from "../src/db/issues";
import { closePool, query, timeBind, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { isReminderDue, isWaitTooLong } from "../src/domain/lateWork";
import {
  addWorkingDays,
  dayInCity,
  previousDay,
  timeInCity,
  type CalendarPeriod,
  type Day,
  type WorkCalendar,
} from "../src/domain/workingDays";
import { lateWorkAlerts } from "../src/jobs/lateWorkAlerts";
import { runNextJob } from "../src/jobs/runJobs";
import { scheduleEvery } from "../src/jobs/schedule";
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
import { findingOf, revisitFields } from "./visits";

// Every test creates accounts, and hashing their passwords takes time.
jest.setTimeout(30_000);

const at = (day: Day, hour = 10) => timeInCity(day, hour);

const monsoon: CalendarPeriod = {
  id: 1,
  name: "Monsoon",
  type: "RESTRICTED",
  firstDay: "2027-01-01",
  lastDay: "2027-01-31",
  appliesToHigh: true,
};
const holiday: CalendarPeriod = {
  ...monsoon,
  id: 2,
  name: "Makar Sankranti",
  type: "HOLIDAY",
  firstDay: "2027-01-14",
  lastDay: "2027-01-14",
  appliesToHigh: false,
};
const withPeriods = (...periods: CalendarPeriod[]): WorkCalendar => ({
  weeklyDaysOff: ["SUNDAY"],
  periods,
});

describe("how long something waits", () => {
  // Monday 11 January 2027.
  const since = at("2027-01-11");

  test.each([
    ["2027-01-13", withPeriods(), false],
    ["2027-01-14", withPeriods(), true],
    ["2027-01-14", withPeriods(monsoon), true],
    ["2027-01-14", withPeriods(holiday), false],
    ["2027-01-15", withPeriods(holiday), true],
  ])("with a limit of 2 working days, on %s", (day, calendar, expected) => {
    expect(isWaitTooLong(since, at(day), 2, calendar)).toBe(expected);
  });

  test("does not count Sunday", () => {
    const saturday = at("2027-01-16");
    expect(isWaitTooLong(saturday, at("2027-01-18"), 1, withPeriods())).toBe(
      false,
    );
    expect(isWaitTooLong(saturday, at("2027-01-19"), 1, withPeriods())).toBe(
      true,
    );
  });

  test("a reminder comes once per working day after the first alert", () => {
    const due = (lastReminder: Date | null, now: Date, repeatDays = 1) =>
      isReminderDue([since], lastReminder, now, repeatDays, withPeriods());

    expect(due(null, at("2027-01-11", 18))).toBe(false);
    expect(due(null, at("2027-01-12"))).toBe(true);
    expect(due(at("2027-01-12"), at("2027-01-12", 18))).toBe(false);
    expect(due(at("2027-01-12"), at("2027-01-13"))).toBe(true);
    expect(due(at("2027-01-16"), at("2027-01-17"))).toBe(false);
    expect(due(at("2027-01-12"), at("2027-01-13"), 2)).toBe(false);
    expect(isReminderDue([], null, at("2027-01-12"), 1, withPeriods())).toBe(
      false,
    );
  });
});

describe("with the database", () => {
  const PLACE = { latitude: 16.8524, longitude: 74.5815 };
  const config = loadTestConfig();
  const today = () => dayInCity(new Date());
  const everyDay = withPeriods();
  const inWorkingDays = (count: number) =>
    addWorkingDays(today(), count, "NORMAL", everyDay)!.day;
  const daysAgo = (count: number): Day =>
    count === 0 ? today() : previousDay(daysAgo(count - 1));

  type Account = { user: User; accessToken: string };
  let app: Express;
  let patil: Account;
  let kale: Account;
  let boss: Account;
  let chief: Account;
  let asha: User;
  let krishna: User;
  let krishnaToken: string;
  let sai: User;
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
    jest.spyOn(console, "log").mockImplementation();
    await deleteTestData();
    app = createApp(config);
    patil = await createAndLogin(app, officer);
    kale = await createAndLogin(app, {
      ...officer,
      fullName: "Ravi Kale",
      phone: "9876543240",
    });
    boss = await createAndLogin(app, admin);
    chief = await createAndLogin(app, {
      ...admin,
      fullName: "Meera Joshi",
      phone: "9876543241",
    });
    asha = await createAccount(citizen, "SYSTEM");
    krishna = await addContractor("Krishna Roadworks", "9876543230");
    sai = await addContractor("Sai Constructions", "9876543231");
    krishnaToken = (await login(app, krishna.phone)).accessToken;
  });
  afterEach(() => jest.restoreAllMocks());

  const addContractor = (companyName: string, phone: string) =>
    createAccount(
      {
        role: "CONTRACTOR",
        fullName: "Nitin Jadhav",
        phone,
        password: PASSWORD,
        companyName,
      },
      "SYSTEM",
    );

  const get = (path: string, { accessToken }: Account = patil) =>
    request(app).get(path).auth(accessToken, { type: "bearer" });
  const post = (path: string, accessToken = patil.accessToken) =>
    request(app).post(path).auth(accessToken, { type: "bearer" });

  function change(
    sql: string,
    binds: Record<string, string | number | Date> = {},
  ) {
    const typed = Object.entries(binds).map(([name, value]) => [
      name,
      value instanceof Date ? timeBind(value) : value,
    ]);
    return withTransaction((connection) =>
      connection.execute(sql, Object.fromEntries(typed)),
    );
  }

  async function addIssue(status: "REPORTED" | "ACKNOWLEDGED") {
    const id = await withTransaction((connection) =>
      insertIssue(connection, {
        reporterId: asha.id,
        status,
        description: "Deep pothole",
        ...PLACE,
      }),
    );
    await change("UPDATE issues SET priority = 'NORMAL' WHERE id = :id", {
      id,
    });
    return id;
  }

  // A job given on 4 January 2027, or on another day, with this deadline.
  async function addJob(deadline: Day, assignedOn: Day = "2027-01-04") {
    const id = await addIssue("ACKNOWLEDGED");
    const assigned = await post(`/officer/issues/${id}/assign`).send({
      contractorId: krishna.contractorId,
      deadline: inWorkingDays(7),
    });
    expect(assigned.status).toBe(201);
    await change(
      `UPDATE deadline_events
       SET deadline_on = TO_DATE(:deadline, 'YYYY-MM-DD'), created_at = :time
       WHERE assignment_id = (SELECT id FROM assignments WHERE issue_id = :id)`,
      { id, deadline, time: at(assignedOn) },
    );
    return id;
  }

  async function start(id: number) {
    const started = await post(`/contractor/jobs/${id}/start`, krishnaToken);
    expect(started.status).toBe(200);
  }

  // A repair sent at this time, for a job with the deadline on 13 January.
  async function addWaitingRepair(sentAt: Date, deadline: Day = "2027-01-13") {
    const id = await addJob(deadline);
    await start(id);
    const sent = await post(`/contractor/jobs/${id}/submissions`, krishnaToken)
      .field({
        client_request_id: randomUUID(),
        captured_at: "2027-01-04T04:30:00.000Z",
      })
      .attach("photos", photo, "photo.jpg");
    expect(sent.status).toBe(201);
    await change(
      `UPDATE deadline_events SET created_at = :time
       WHERE event_type = 'PAUSED'
         AND assignment_id = (SELECT id FROM assignments WHERE issue_id = :id)`,
      { id, time: sentAt },
    );
    await change(
      `UPDATE issue_photos SET received_at = :time
       WHERE issue_id = :id AND kind = 'REPAIR'`,
      { id, time: sentAt },
    );
    return { id, submissionId: sent.body.job.submissions.at(-1).id as number };
  }

  async function visit(submissionId: number, finishedAt: Date) {
    const request = await revisitFields(submissionId);
    const sent = await post(`/officer/submissions/${submissionId}/photos`)
      .field({
        client_request_id: randomUUID(),
        captured_at: "2027-01-04T04:30:00.000Z",
        device_lat: "16.8524",
        device_lng: "74.5815",
        ...request,
      })
      .attach("photo", photo, "photo.jpg");
    expect(sent.status).toBe(201);
    const [{ ID: visitId }] = await query<{ ID: number }>(
      "SELECT MAX(id) AS id FROM site_inspections WHERE submission_id = :id",
      { id: submissionId },
    );
    const { path, ids } = await findingOf(visitId);
    const saved = await post(path).send({
      ...ids,
      finding: "REPAIRED",
      notes: "Edges are sealed",
    });
    expect(saved.status).toBe(200);
    await change(
      "UPDATE site_inspections SET finished_at = :time WHERE id = :id",
      { id: visitId, time: finishedAt },
    );
    return visitId;
  }

  // Runs the check and the reminders as if it were this time. The rows they add
  // get that time too, because the database uses its own clock.
  async function checkAt(time: Date, settings: Config = config) {
    const [{ LAST }] = await query<{ LAST: number }>(
      "SELECT NVL(MAX(id), 0) AS last FROM notifications",
      {},
    );
    const [{ LAST_FLAG }] = await query<{ LAST_FLAG: number }>(
      "SELECT NVL(MAX(id), 0) AS last_flag FROM issue_flags",
      {},
    );
    const stamp = async () => {
      await change(
        "UPDATE notifications SET created_at = :time WHERE id > :last",
        { time, last: LAST },
      );
      await change(
        "UPDATE issue_flags SET created_at = :time WHERE id > :last",
        { time, last: LAST_FLAG },
      );
    };
    await change("DELETE FROM jobs");
    await scheduleEvery(15, ["CHECK_DEADLINES", "SEND_REMINDERS"], 3)(time);
    while (await runNextJob(lateWorkAlerts(settings, () => time))) {
      await stamp();
    }
    const failed = await query("SELECT id FROM jobs WHERE state <> 'DONE'", {});
    expect(failed).toEqual([]);
  }

  const NO_DISPUTES = { disputes: 0, reinspections: 0, siteChecks: 0 };
  const LATE = ["DEADLINE_MISSED", "VISIT_LATE", "DECISION_LATE", "REMINDER"];
  interface Sent {
    eventType: string;
    issueId: number | null;
    message: string | null;
    lateCounts: object | null;
  }

  async function inbox(account: Account): Promise<Sent[]> {
    const { body } = await get("/me/notifications?pageSize=100", account);
    return body.notifications.reverse();
  }

  const alerts = async (account: Account) =>
    (await inbox(account))
      .filter(({ eventType }) => LATE.includes(eventType))
      .map(({ eventType }) => eventType);

  const reminders = async (account: Account) =>
    (await inbox(account))
      .filter(({ eventType }) => eventType === "REMINDER")
      .map(({ lateCounts }) => lateCounts);

  const escalations = () =>
    query<{ REASON: string; CLEAR_REASON: string | null }>(
      `SELECT reason, clear_reason FROM issue_flags
       WHERE flag_type = 'ESCALATED' ORDER BY id`,
      {},
    );

  const jobRow = (issueId: number) =>
    query(
      `SELECT i.status, a.contractor_id, a.assigned_by, a.started_at,
              a.ended_at, a.is_on_time, c.company_name, u.is_active
       FROM issues i JOIN assignments a ON a.issue_id = i.id
       JOIN contractors c ON c.id = a.contractor_id
       JOIN users u ON u.contractor_id = c.id
       WHERE i.id = :id`,
      { id: issueId },
    );

  describe("a missed deadline", () => {
    test("is escalated once, with a reminder on the next working day", async () => {
      const id = await addJob("2027-01-15");
      const before = await jobRow(id);

      await checkAt(at("2027-01-15", 23));
      expect(await escalations()).toEqual([]);

      await checkAt(at("2027-01-16", 0));
      await checkAt(at("2027-01-16", 18));
      // Sunday.
      await checkAt(at("2027-01-17"));
      expect(await escalations()).toEqual([
        { REASON: "The deadline 2027-01-15 has passed", CLEAR_REASON: null },
      ]);
      for (const person of [patil, boss, chief]) {
        expect(await alerts(person)).toEqual(["DEADLINE_MISSED"]);
      }
      expect(await inbox(patil)).toMatchObject([
        {
          issueId: id,
          message: "The deadline 2027-01-15 has passed. Work has not started.",
        },
      ]);

      await checkAt(at("2027-01-18", 9));
      await checkAt(at("2027-01-18", 17));
      expect(await reminders(patil)).toEqual([
        { overdue: 1, visits: 0, decisions: 0, ...NO_DISPUTES },
      ]);
      await checkAt(at("2027-01-19"));
      expect(await reminders(boss)).toHaveLength(2);

      expect(await alerts(kale)).toEqual([]);
      const contractorInbox = await inbox({
        user: krishna,
        accessToken: krishnaToken,
      });
      expect(contractorInbox.map(({ eventType }) => eventType)).toEqual([
        "JOB_ASSIGNED",
      ]);
      expect(await jobRow(id)).toEqual(before);
      expect(
        await query(
          "SELECT issue_id FROM audit_log WHERE new_value = 'ESCALATED'",
          {},
        ),
      ).toEqual([{ ISSUE_ID: id }]);
    });

    test("is not escalated while the deadline is paused", async () => {
      const waitingForVisit = await addWaitingRepair(at("2027-01-13"));
      const waitingForDecision = await addWaitingRepair(at("2027-01-13"));
      await visit(waitingForDecision.submissionId, at("2027-01-14"));
      const pausedByOfficer = await addJob("2027-01-13");
      await post(`/officer/issues/${pausedByOfficer}/deadline/pause`)
        .send({ reason: "The water pipe is being repaired" })
        .expect(200);

      await checkAt(at("2027-01-30"));

      expect(await escalations()).toEqual([]);
      const late = await inbox(boss);
      expect(
        late.filter(({ eventType }) => eventType === "DEADLINE_MISSED"),
      ).toEqual([]);
      expect(waitingForVisit.id).not.toBe(waitingForDecision.id);
    });

    test("sends no overdue reminder after the clock is paused", async () => {
      const id = await addJob("2027-01-13");
      await checkAt(at("2027-01-14"));
      await change(
        `INSERT INTO deadline_events (assignment_id, event_type, deadline_on,
                                      reason, pause_cause, created_by, created_at)
         SELECT id, 'PAUSED', DATE '2027-01-13', 'Pipe work', 'OFFICER',
                assigned_by, :time FROM assignments WHERE issue_id = :id`,
        { id, time: at("2027-01-14", 12) },
      );

      await checkAt(at("2027-01-18"));

      expect(await reminders(patil)).toEqual([]);
      expect(await escalations()).toMatchObject([{ CLEAR_REASON: null }]);
    });

    test("one reminder sums up everything that is late for a person", async () => {
      await addJob("2027-01-13");
      await addJob("2027-01-13");
      const { submissionId } = await addWaitingRepair(at("2027-01-11"));
      await addWaitingRepair(at("2027-01-11"));
      await visit(submissionId, at("2027-01-11", 15));

      await checkAt(at("2027-01-14"));
      expect(await alerts(patil)).toEqual([
        "DEADLINE_MISSED",
        "DEADLINE_MISSED",
        "VISIT_LATE",
      ]);
      await checkAt(at("2027-01-15"));

      expect(await reminders(patil)).toEqual([
        { overdue: 2, visits: 1, decisions: 0, ...NO_DISPUTES },
      ]);
      expect(await reminders(kale)).toEqual([
        { overdue: 0, visits: 1, decisions: 0, ...NO_DISPUTES },
      ]);
      expect(await reminders(boss)).toEqual([
        { overdue: 2, visits: 0, decisions: 1, ...NO_DISPUTES },
      ]);
    });

    test("goes to the Admins if the Officer is deactivated", async () => {
      await addJob("2027-01-15");
      await request(app)
        .patch(`/admin/users/${patil.user.id}`)
        .auth(boss.accessToken, { type: "bearer" })
        .send({ isActive: false })
        .expect(200);

      await checkAt(at("2027-01-16"));
      await checkAt(at("2027-01-18"));

      for (const person of [boss, chief]) {
        const [alert, reminder] = (await inbox(person)).filter(
          ({ eventType }) => LATE.includes(eventType),
        );
        expect(alert.message).toContain(
          "The responsible Officer is no longer active",
        );
        expect(reminder.lateCounts).toMatchObject({ overdue: 1 });
      }
      expect(
        await query("SELECT id FROM notifications WHERE user_id = :id", {
          id: patil.user.id,
        }),
      ).toEqual([]);
    });
  });

  describe("an escalated job", () => {
    const addLateJob = async () => {
      const id = await addJob(daysAgo(1), daysAgo(9));
      await checkAt(new Date());
      expect(await escalations()).toMatchObject([{ CLEAR_REASON: null }]);
      return id;
    };
    const clearReason = async () => (await escalations())[0].CLEAR_REASON;
    const extend = (id: number, deadline: Day) =>
      post(`/officer/issues/${id}/deadline`)
        .send({ deadline, reason: "Rain" })
        .expect(200);

    test("keeps the flag when work starts late, and says so once", async () => {
      const id = await addLateJob();
      await start(id);
      await start(id);
      await checkAt(new Date());

      expect(await escalations()).toHaveLength(1);
      expect(await clearReason()).toBeNull();
      for (const person of [patil, boss, chief]) {
        const started = (await inbox(person)).filter(
          ({ eventType }) => eventType === "WORK_STARTED",
        );
        expect(started).toHaveLength(1);
        expect(started[0].message).toContain("Started late, still overdue");
      }
      expect(
        (await get(`/officer/issues/${id}/assignment`)).body,
      ).toMatchObject({
        issue: { job: { isOverdue: true, isStartedLate: true } },
      });
      expect((await get("/admin/escalations", boss)).body).toMatchObject({
        overdue: [
          {
            id,
            isStartedLate: true,
            contractor: { companyName: "Krishna Roadworks" },
            officer: { isActive: true },
          },
        ],
      });
    });

    test("comes before the other jobs in the list of the Officer", async () => {
      const inTime = await addJob(inWorkingDays(3), daysAgo(9));
      const late = await addLateJob();
      const unassigned = await addIssue("ACKNOWLEDGED");
      const { body } = await get("/officer/assignments");
      expect(body.issues.map((issue: { id: number }) => issue.id)).toEqual([
        unassigned,
        late,
        inTime,
      ]);
    });

    test("starting in time tells only the Officer", async () => {
      await start(await addJob(today(), daysAgo(9)));
      expect(await inbox(boss)).toEqual([]);
      expect(await inbox(patil)).toMatchObject([
        { eventType: "WORK_STARTED", message: null },
      ]);
    });

    test("loses the flag when the deadline moves to a future day", async () => {
      const id = await addLateJob();
      await start(id);
      await extend(id, today());
      expect(await clearReason()).toBeNull();

      const later = inWorkingDays(3);
      await extend(id, later);
      expect(await clearReason()).toBe(`The deadline moved to ${later}`);
      expect((await get("/admin/escalations", boss)).body.overdue).toEqual([]);
      const { body } = await get(`/officer/issues/${id}/assignment`);
      expect(body.issue.job.isStartedLate).toBe(false);
    });

    test("loses the flag when the job goes to another contractor", async () => {
      const id = await addLateJob();
      await post(`/officer/issues/${id}/reassign`)
        .send({
          contractorId: sai.contractorId,
          deadline: inWorkingDays(3),
          reason: "No crew available",
        })
        .expect(201);
      expect(await clearReason()).toBe("The job went to another contractor");
    });

    test("loses the flag when the issue is rejected", async () => {
      const id = await addLateJob();
      await post(`/officer/issues/${id}/reject`)
        .send({ reason: "NOT_A_POTHOLE" })
        .expect(200);
      expect(await clearReason()).toBe("The job was cancelled");
    });

    test("loses the flag when the issue is resolved", async () => {
      const id = await addLateJob();
      await start(id);
      const sent = await post(
        `/contractor/jobs/${id}/submissions`,
        krishnaToken,
      )
        .field({
          client_request_id: randomUUID(),
          captured_at: new Date().toISOString(),
        })
        .attach("photos", photo, "photo.jpg");
      const visitId = await visit(
        sent.body.job.submissions.at(-1).id,
        new Date(),
      );
      expect(await clearReason()).toBeNull();

      await post(`/admin/repairs/${id}/approve`, boss.accessToken)
        .send({ visitId })
        .expect(200);
      expect(await clearReason()).toBe("The issue was resolved");
    });
  });

  describe("a repair that waits too long", () => {
    test("for a visit reminds the Officers, with its own type", async () => {
      const { id } = await addWaitingRepair(at("2027-01-11"));

      await checkAt(at("2027-01-13"));
      expect(await alerts(patil)).toEqual([]);
      await checkAt(at("2027-01-14"));
      await checkAt(at("2027-01-14", 18));
      await checkAt(at("2027-01-15"));

      for (const person of [patil, kale]) {
        expect(await alerts(person)).toEqual(["VISIT_LATE", "REMINDER"]);
        expect(await reminders(person)).toEqual([
          { overdue: 0, visits: 1, decisions: 0, ...NO_DISPUTES },
        ]);
      }
      expect(await alerts(boss)).toEqual([]);
      expect(await escalations()).toEqual([]);
      expect((await inbox(kale))[0]).toMatchObject({ issueId: id });
    });

    test("for a visit reminds only Officers who may make it", async () => {
      await addWaitingRepair(at("2027-01-11"));
      await checkAt(at("2027-01-14"), {
        ...config,
        verification: { ...config.verification, assignerMayVerify: false },
      });
      expect(await alerts(patil)).toEqual([]);
      expect(await alerts(kale)).toEqual(["VISIT_LATE"]);
    });

    test("for a decision reminds the Admins", async () => {
      const { submissionId } = await addWaitingRepair(at("2027-01-07"));
      await visit(submissionId, at("2027-01-11"));

      await checkAt(at("2027-01-13"));
      expect(await alerts(boss)).toEqual([]);
      await checkAt(at("2027-01-14"));
      await checkAt(at("2027-01-15"));

      for (const person of [boss, chief]) {
        expect(await alerts(person)).toEqual(["DECISION_LATE", "REMINDER"]);
        expect(await reminders(person)).toEqual([
          { overdue: 0, visits: 0, decisions: 1, ...NO_DISPUTES },
        ]);
      }
      expect(await alerts(patil)).toEqual([]);
    });

    test("counts through a monsoon limit but not through a holiday", async () => {
      await change(
        `INSERT INTO calendar_periods (name, period_type, first_day, last_day,
                                       applies_to_high, created_at)
         VALUES ('Monsoon', 'RESTRICTED', DATE '2027-01-01', DATE '2027-01-31',
                 1, SYSTIMESTAMP)`,
      );
      await change(
        `INSERT INTO calendar_periods (name, period_type, first_day, last_day,
                                       applies_to_high, created_at)
         VALUES ('Makar Sankranti', 'HOLIDAY', DATE '2027-01-14',
                 DATE '2027-01-14', 0, SYSTIMESTAMP)`,
      );
      await addWaitingRepair(at("2027-01-11"));

      await checkAt(at("2027-01-14"));
      expect(await alerts(patil)).toEqual([]);
      await checkAt(at("2027-01-15"));
      await checkAt(at("2027-01-16"));
      expect(await alerts(patil)).toEqual(["VISIT_LATE", "REMINDER"]);
    });

    test("starts again when an Admin asks for another visit", async () => {
      const { id, submissionId } = await addWaitingRepair(at("2027-01-04"));
      await checkAt(at("2027-01-07"));
      const visitId = await visit(submissionId, at("2027-01-08"));
      await post(`/admin/repairs/${id}/ask-visit`, boss.accessToken)
        .send({ visitId, reason: "The photo is blurred" })
        .expect(200);
      await change(
        "UPDATE site_inspections SET revisit_asked_at = :time WHERE id = :id",
        { id: visitId, time: at("2027-01-11") },
      );

      await checkAt(at("2027-01-13"));
      expect(await alerts(patil)).toEqual(["VISIT_LATE"]);
      await checkAt(at("2027-01-14"));
      expect(await alerts(patil)).toEqual(["VISIT_LATE", "VISIT_LATE"]);
      expect(await alerts(boss)).toEqual([]);
    });
  });

  test("the checks are added once per interval", async () => {
    const schedule = scheduleEvery(15, ["CHECK_DEADLINES"], 3);
    const other = scheduleEvery(15, ["CHECK_DEADLINES"], 3);
    const minute = (value: number) => new Date(Date.UTC(2027, 0, 4, 5, value));
    await schedule(minute(1));
    await schedule(minute(14));
    await other(minute(14));
    await schedule(minute(15));
    await other(minute(47));
    expect(
      await query<{ TOTAL: number }>("SELECT COUNT(*) AS total FROM jobs", {}),
    ).toEqual([{ TOTAL: 3 }]);
  });

  test("only an Admin sees the overdue jobs", async () => {
    await get("/admin/escalations", patil).expect(403);
    await request(app).get("/admin/escalations").expect(401);
  });

  describe("reading messages", () => {
    async function addMessages() {
      await addJob("2027-01-13");
      await addJob("2027-01-13");
      await checkAt(at("2027-01-14"));
      return (await get("/me/notifications", patil)).body.notifications;
    }
    const unread = async (account: Account) =>
      (await get("/me/notifications/unread-count", account)).body.unread;

    test("tells the contractor which jobs are still theirs", async () => {
      const kept = await addJob("2027-01-13");
      const lost = await addJob("2027-01-13");
      await post(`/officer/issues/${lost}/reassign`)
        .send({
          contractorId: sai.contractorId,
          deadline: inWorkingDays(3),
          reason: "No crew available",
        })
        .expect(201);
      const { body } = await get("/me/notifications", {
        user: krishna,
        accessToken: krishnaToken,
      });
      expect(
        body.notifications.map(
          (message: { issueId: number; issue: { isOwnOpenJob: boolean } }) => [
            message.issueId,
            message.issue.isOwnOpenJob,
          ],
        ),
      ).toEqual([
        [lost, false],
        [lost, false],
        [kept, true],
      ]);
    });

    test("marks one or all as read", async () => {
      const [newest, oldest] = await addMessages();
      expect(newest).toMatchObject({ isRead: false, lateCounts: null });
      expect(await unread(patil)).toBe(2);

      const read = () =>
        post(`/me/notifications/${newest.id}/read`).expect(200);
      expect((await read()).body).toEqual({ unread: 1 });
      expect((await read()).body).toEqual({ unread: 1 });
      expect((await get("/me/notifications?show=unread")).body).toMatchObject({
        notifications: [{ id: oldest.id }],
        total: 1,
        unread: 1,
      });

      await post("/me/notifications/read")
        .send({ lastId: newest.id })
        .expect(200, { unread: 0 });
      expect(await unread(boss)).toBe(2);
    });

    test("a message that arrives meanwhile stays unread", async () => {
      const [, oldest] = await addMessages();
      await post("/me/notifications/read")
        .send({ lastId: oldest.id })
        .expect(200, { unread: 1 });
    });

    test("nobody can read the messages of someone else", async () => {
      const [newest] = await addMessages();
      await post(
        `/me/notifications/${newest.id}/read`,
        kale.accessToken,
      ).expect(404);
      await post("/me/notifications/read", kale.accessToken)
        .send({ lastId: newest.id })
        .expect(200);
      expect(await unread(patil)).toBe(2);
      await request(app)
        .post(`/me/notifications/${newest.id}/read`)
        .expect(401);
      await post("/me/notifications/read").send({}).expect(400);
      await get("/me/notifications?show=old").expect(400);
    });
  });
});
