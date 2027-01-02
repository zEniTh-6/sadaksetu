import { randomUUID } from "node:crypto";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import type { Config } from "../src/config";
import { copySupports } from "../src/db/issueSupports";
import { insertIssue } from "../src/db/issues";
import { closePool, query, timeBind, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { opensDispute, readDisputeChance } from "../src/domain/disputes";
import {
  addWorkingDays,
  dayInCity,
  previousDay,
  timeInCity,
} from "../src/domain/workingDays";
import { closeFeedback } from "../src/jobs/closeFeedback";
import { lateWorkAlerts } from "../src/jobs/lateWorkAlerts";
import {
  admin,
  citizen,
  createAndLogin,
  officer,
  PASSWORD,
  login,
} from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";
import { findingOf } from "./visits";

jest.setTimeout(30_000);

describe("whether an answer opens a dispute", () => {
  const notFixed = (
    reason: "STILL_THERE" | "WRONG_PLACE",
    disputeId: number | null,
  ) => ({ answer: "NOT_FIXED" as const, reason, disputeId });

  test("the first one always does", () => {
    const fixed = { answer: "YES_FIXED" as const, reason: null, disputeId: 1 };
    expect(readDisputeChance([], [1])).toBe("ALWAYS");
    expect(opensDispute("STILL_THERE", false, [fixed], [1])).toBe(true);
  });

  test("after a dismissal it needs another reason or a new photo", () => {
    const own = [notFixed("STILL_THERE", 1)];
    expect(opensDispute("STILL_THERE", false, own, [1])).toBe(false);
    expect(opensDispute("WRONG_PLACE", false, own, [1])).toBe(true);
    expect(opensDispute("STILL_THERE", true, own, [1])).toBe(true);
  });

  test("after two dismissals it never does", () => {
    const own = [notFixed("STILL_THERE", 1), notFixed("WRONG_PLACE", 2)];
    expect(opensDispute("STILL_THERE", true, own, [1, 2])).toBe(false);
  });
});

describe("with the database", () => {
  const PLACE = { latitude: 16.8524, longitude: 74.5815 };
  const HERE = { device_lat: "16.8524", device_lng: "74.5815" };
  const FAR = { device_lat: "16.8624", device_lng: "74.5815" };
  const CAPTURED = "2027-01-04T04:30:00.000Z";
  const config = loadTestConfig();
  const DAY_MS = 24 * 60 * 60 * 1000;

  type Account = { user: User; accessToken: string };
  let app: Express;
  let patil: Account;
  let kale: Account;
  let boss: Account;
  let chief: Account;
  let asha: Account;
  let ravi: Account;
  let stranger: Account;
  let krishna: Account;
  let sai: Account;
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
    chief = await createAndLogin(app, {
      ...admin,
      fullName: "Meera Joshi",
      phone: "9876543241",
    });
    asha = await createAndLogin(app, citizen);
    ravi = await createAndLogin(app, {
      ...citizen,
      fullName: "Ravi Supporter",
      phone: "9876543250",
    });
    stranger = await createAndLogin(app, {
      ...citizen,
      fullName: "Sunil Stranger",
      phone: "9876543251",
    });
    krishna = await addContractor("Krishna Roadworks", "9876543230");
    sai = await addContractor("Sai Constructions", "9876543231");
  });

  async function addContractor(companyName: string, phone: string) {
    const user = await createAccount(
      {
        role: "CONTRACTOR",
        fullName: "Nitin Jadhav",
        phone,
        password: PASSWORD,
        companyName,
      },
      "SYSTEM",
    );
    return { user, accessToken: (await login(app, phone)).accessToken };
  }

  const get = (path: string, { accessToken }: Account) =>
    request(app).get(path).auth(accessToken, { type: "bearer" });
  const post = (path: string, { accessToken }: Account) =>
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

  const sendPhoto = (path: string, who: Account, place: object = HERE) =>
    post(path, who)
      .field({
        client_request_id: randomUUID(),
        captured_at: CAPTURED,
        ...place,
      })
      .attach("photo", photo, "photo.jpg");

  async function repairAndApprove(id: number, approver = boss) {
    await post(`/contractor/jobs/${id}/start`, krishna).expect(200);
    const sent = await post(`/contractor/jobs/${id}/submissions`, krishna)
      .field({ client_request_id: randomUUID(), captured_at: CAPTURED })
      .attach("photos", photo, "photo.jpg")
      .expect(201);
    const submissionId = sent.body.job.submissions.at(-1).id;
    await sendPhoto(
      `/officer/submissions/${submissionId}/photos`,
      patil,
    ).expect(201);
    const [{ ID: visitId }] = await query<{ ID: number }>(
      "SELECT MAX(id) AS id FROM site_inspections",
    );
    const { path, ids } = await findingOf(visitId);
    await post(path, patil)
      .send({ ...ids, finding: "REPAIRED" })
      .expect(200);
    await post(`/admin/repairs/${id}/approve`, approver)
      .send({ visitId })
      .expect(200);
  }

  async function support(id: number, who: Account) {
    await post(`/issues/${id}/support`, who).expect(201);
  }

  // Reported by Asha, supported by Ravi, repaired by Krishna, approved by boss.
  async function addResolved() {
    const id = await withTransaction((connection) =>
      insertIssue(connection, {
        reporterId: asha.user.id,
        status: "ACKNOWLEDGED",
        description: "Deep pothole",
        ...PLACE,
      }),
    );
    await withTransaction((connection) =>
      connection.execute(
        `INSERT INTO issue_photos (issue_id, kind, uploaded_by, content,
           thumbnail, mime_type, size_bytes, sha256, received_at, created_at)
         VALUES (:id, 'REPORT', :user_id, :content, :content, 'image/jpeg', 1,
                 'x', SYSTIMESTAMP, SYSTIMESTAMP)`,
        { id, user_id: asha.user.id, content: photo },
      ),
    );
    await support(id, ravi);
    await change("UPDATE issues SET priority = 'NORMAL' WHERE id = :id", {
      id,
    });
    await post(`/officer/issues/${id}/assign`, patil)
      .send({
        contractorId: krishna.user.contractorId,
        deadline: addWorkingDays(dayInCity(new Date()), 7, "NORMAL", {
          weeklyDaysOff: ["SUNDAY"],
          periods: [],
        })!.day,
      })
      .expect(201);
    await repairAndApprove(id);
    return id;
  }

  const answer = (
    id: number,
    who: Account,
    fields: Record<string, string> = {},
  ) =>
    post(`/issues/${id}/feedback`, who).field({
      answer: "NOT_FIXED",
      client_request_id: randomUUID(),
      ...(fields.answer === "YES_FIXED" ? {} : { reason: "STILL_THERE" }),
      ...fields,
    });

  const answerWithPhoto = (id: number, who: Account, place: object = HERE) =>
    answer(id, who, { captured_at: CAPTURED, ...place }).attach(
      "photo",
      photo,
      "photo.jpg",
    );

  async function addDisputed() {
    const id = await addResolved();
    await answer(id, asha).expect(201);
    return id;
  }

  const feedbackOf = async (id: number, who: Account) =>
    (await get(`/issues/${id}/feedback`, who).expect(200)).body.feedback;

  const disputeOf = async (id: number, who = boss) =>
    (await get(`/admin/disputes/${id}`, who).expect(200)).body.issue.dispute;

  const CAUSE = { cause: "POOR_REPAIR", causeReason: "The filling sank" };

  // Decides on what the Admin sees now, or on the given answer and finding.
  async function decide(
    id: number,
    action: "dismiss" | "reopen" | "reinspect",
    body: object = {},
    who = boss,
  ) {
    const { latest } = await disputeOf(id, who);
    return post(`/admin/disputes/${id}/${action}`, who).send({
      ...latest,
      reason: "We looked at the photos",
      ...(action === "reopen" ? { decision: "SAME_CONTRACTOR", ...CAUSE } : {}),
      ...body,
    });
  }

  async function askReinspection(id: number) {
    expect((await decide(id, "reinspect")).status).toBe(200);
    const [{ ID }] = await query<{ ID: number }>(
      "SELECT MAX(id) AS id FROM reinspections",
    );
    return ID;
  }

  const statusOf = async (id: number) =>
    (
      await query<{ STATUS: string }>(
        "SELECT status FROM issues WHERE id = :id",
        { id },
      )
    )[0].STATUS;

  const openFlags = async (id: number) =>
    (
      await query<{ FLAG_TYPE: string }>(
        `SELECT flag_type FROM issue_flags
         WHERE issue_id = :id AND cleared_at IS NULL`,
        { id },
      )
    ).map(({ FLAG_TYPE }) => FLAG_TYPE);

  const notified = async ({ user }: Account) =>
    (
      await query<{ EVENT_TYPE: string }>(
        "SELECT event_type FROM notifications WHERE user_id = :id ORDER BY id",
        { id: user.id },
      )
    ).map(({ EVENT_TYPE }) => EVENT_TYPE);

  const audited = (action: string) =>
    query<{
      ACTOR_ID: number;
      REASON: string | null;
      NEW_VALUE: string | null;
      EVIDENCE_REFS: string | null;
    }>(
      `SELECT actor_id, reason, new_value, evidence_refs FROM audit_log
       WHERE action = :action ORDER BY id`,
      { action },
    );

  const disputeCount = async () =>
    (await query<{ N: number }>("SELECT COUNT(*) AS n FROM disputes"))[0].N;

  const endWindow = (id: number) =>
    change("UPDATE issues SET feedback_until = :time WHERE id = :id", {
      id,
      time: new Date(Date.now() - 1000),
    });

  async function runJob(
    handlers: ReturnType<typeof closeFeedback>,
    type: "CLOSE_FEEDBACK" | "SEND_REMINDERS",
  ) {
    return withTransaction((connection) => handlers[type]!(connection, 1));
  }

  describe("who may answer", () => {
    test("the reporter and the supporters are asked", async () => {
      const id = await addResolved();
      for (const person of [asha, ravi]) {
        expect(await notified(person)).toContain("ISSUE_RESOLVED");
        expect(await feedbackOf(id, person)).toMatchObject({
          canAnswer: true,
          answer: null,
          nextDispute: "ALWAYS",
          verifiedAt: expect.any(String),
        });
      }
      expect(await notified(stranger)).toEqual([]);
    });

    test("nobody else gets in", async () => {
      const id = await addResolved();
      expect((await answer(id, stranger)).status).toBe(404);
      expect((await get(`/issues/${id}/feedback`, stranger)).status).toBe(404);
      const photoPath = `/issues/${id}/feedback/photos/before`;
      expect((await get(photoPath, stranger)).status).toBe(404);
      for (const person of [patil, boss, krishna]) {
        expect((await answer(id, person)).status).toBe(403);
      }
      expect((await request(app).post(`/issues/${id}/feedback`)).status).toBe(
        401,
      );
      expect(await openFlags(id)).toEqual([]);
    });

    test("someone who supports it after it was resolved is not asked", async () => {
      const id = await addResolved();
      expect((await post(`/issues/${id}/support`, stranger)).status).toBe(409);
      const own = await withTransaction((connection) =>
        insertIssue(connection, {
          reporterId: stranger.user.id,
          status: "REPORTED",
          description: "Same pothole",
          ...PLACE,
        }),
      );
      await withTransaction((connection) => copySupports(connection, own, id));
      expect((await answer(id, stranger)).status).toBe(404);

      await answer(id, asha).expect(201);
      expect((await decide(id, "reopen")).status).toBe(200);
      await repairAndApprove(id);
      expect((await answer(id, stranger)).status).toBe(201);
    });

    test("only Admins see disputes", async () => {
      const id = await addDisputed();
      for (const person of [patil, asha, krishna]) {
        for (const path of ["", "/decided", `/${id}`]) {
          const { status } = await get(`/admin/disputes${path}`, person);
          expect(status).toBe(403);
        }
        for (const action of ["dismiss", "reopen", "reinspect"]) {
          const path = `/admin/disputes/${id}/${action}`;
          expect((await post(path, person).send({})).status).toBe(403);
        }
      }
      const resolved = await addResolved();
      expect((await get(`/admin/disputes/${resolved}`, boss)).status).toBe(404);
    });
  });

  describe("an answer", () => {
    test("is refused when the time is over", async () => {
      const id = await addResolved();
      await endWindow(id);
      const refused = await answer(id, asha);
      expect(refused.status).toBe(409);
      expect(refused.body.error.message).toBe("The time to answer is over.");
      expect(await openFlags(id)).toEqual([]);
      expect((await feedbackOf(id, asha)).canAnswer).toBe(false);
    });

    test("is checked", async () => {
      const id = await addResolved();
      const cases: [Record<string, string>, boolean][] = [
        [{ reason: "" }, false],
        [{ reason: "TOO_SMALL" }, false],
        [{ answer: "NO_RESPONSE" }, false],
        [{ answer: "YES_FIXED", reason: "STILL_THERE" }, false],
        [{ client_request_id: "" }, false],
        [{ device_lat: "16.85" }, false],
        [{}, true],
        [{ answer: "YES_FIXED", captured_at: CAPTURED }, true],
      ];
      for (const [fields, hasPhoto] of cases) {
        const sent = answer(id, asha, fields);
        const { status } = await (hasPhoto
          ? sent.attach("photo", photo, "photo.jpg")
          : sent);
        expect(status).toBe(400);
      }
      const text = await answer(id, asha, { captured_at: CAPTURED }).attach(
        "photo",
        Buffer.from("not a photo"),
        "photo.jpg",
      );
      expect(text.status).toBe(400);
    });

    test("can be changed, and every answer is kept", async () => {
      const id = await addResolved();
      await answer(id, ravi, { answer: "YES_FIXED" }).expect(201);
      expect(await openFlags(id)).toEqual([]);
      await answer(id, ravi, { reason: "BROKE_AGAIN" }).expect(201);
      await answer(id, ravi, { answer: "YES_FIXED" }).expect(201);

      expect((await feedbackOf(id, ravi)).answer.answer).toBe("YES_FIXED");
      const { people } = await disputeOf(id);
      const person = people.find(
        ({ isReporter }: { isReporter: boolean }) => !isReporter,
      );
      expect(
        person.answers.map((entry: { answer: string }) => entry.answer),
      ).toEqual(["YES_FIXED", "NOT_FIXED", "YES_FIXED"]);
      // Only an Admin closes the dispute.
      expect(await openFlags(id)).toEqual(["DISPUTED"]);
    });

    test("is saved once when the phone sends it again", async () => {
      const id = await addResolved();
      const fields = { client_request_id: randomUUID() };
      await answer(id, asha, fields).expect(201);
      await answer(id, asha, fields).expect(200);
      await answer(id, asha).expect(200);
      const other = await addResolved();
      expect((await answer(other, asha, fields)).status).toBe(409);
      expect((await disputeOf(id)).people[0].answers).toHaveLength(1);
    });
  });

  describe("not fixed", () => {
    test("opens a dispute and keeps the status", async () => {
      const id = await addDisputed();
      await answer(id, ravi, { reason: "WRONG_PLACE" }).expect(201);

      expect(await statusOf(id)).toBe("RESOLVED");
      expect(await openFlags(id)).toEqual(["DISPUTED"]);
      expect(await disputeCount()).toBe(1);
      for (const person of [boss, chief]) {
        const events = await notified(person);
        expect(events.filter((e) => e === "DISPUTE_OPENED")).toHaveLength(1);
      }
      const { disputes } = (await get("/admin/disputes", boss)).body;
      expect(disputes).toMatchObject([
        {
          id,
          status: "RESOLVED",
          waitingFor: "DECISION",
          waitingSince: expect.any(String),
          counts: { fixed: 0, notFixed: 2, noResponse: 0, notYet: 0 },
        },
      ]);
    });

    test("keeps when and where the photo was taken", async () => {
      const id = await addResolved();
      await answerWithPhoto(id, asha, {
        ...FAR,
        device_accuracy_m: "10",
      }).expect(201);
      await answerWithPhoto(id, ravi, {}).expect(201);

      const { people } = await disputeOf(id);
      const [far, unknown] = people.map(
        ({ answers }: { answers: { photo: object }[] }) => answers[0].photo,
      );
      expect(far).toMatchObject({
        capturedAt: CAPTURED,
        receivedAt: expect.any(String),
        latitude: 16.8624,
        accuracyM: 10,
        distanceM: 1112,
        isFarAway: true,
      });
      expect(unknown).toMatchObject({ distanceM: null, isFarAway: false });
      expect((await get(far.photoUrl, boss)).status).toBe(200);
      expect(await openFlags(id)).toEqual(["DISPUTED"]);
    });
  });

  describe("silence", () => {
    test("is stored as no response and never counts as fixed", async () => {
      const id = await addDisputed();
      await endWindow(id);
      await runJob(closeFeedback(), "CLOSE_FEEDBACK");
      await runJob(closeFeedback(), "CLOSE_FEEDBACK");

      const rows = await query<{ ANSWER: string }>(
        "SELECT answer FROM feedback_answers ORDER BY id",
      );
      expect(rows.map(({ ANSWER }) => ANSWER)).toEqual([
        "NOT_FIXED",
        "NO_RESPONSE",
      ]);
      const [listed] = (await get("/admin/disputes", boss)).body.disputes;
      expect(listed.counts).toEqual({
        fixed: 0,
        notFixed: 1,
        noResponse: 1,
        notYet: 0,
      });
    });

    test("is not stored while there is time", async () => {
      await addResolved();
      await runJob(closeFeedback(), "CLOSE_FEEDBACK");
      expect(await query("SELECT id FROM feedback_answers")).toEqual([]);
    });

    test("does not close an open dispute", async () => {
      const id = await addDisputed();
      await endWindow(id);
      const { latest } = await disputeOf(id);
      await runJob(closeFeedback(), "CLOSE_FEEDBACK");

      expect(await openFlags(id)).toEqual(["DISPUTED"]);
      const dismissed = await decide(id, "dismiss", latest);
      expect(dismissed.status).toBe(200);
      expect(await openFlags(id)).toEqual([]);
    });
  });

  describe("dismissing", () => {
    test("needs a reason, which the citizen reads", async () => {
      const id = await addDisputed();
      expect((await decide(id, "dismiss", { reason: " " })).status).toBe(400);
      expect(await openFlags(id)).toEqual(["DISPUTED"]);

      expect((await decide(id, "dismiss")).status).toBe(200);
      expect(await statusOf(id)).toBe("RESOLVED");
      expect(await openFlags(id)).toEqual([]);
      expect((await feedbackOf(id, asha)).replies).toMatchObject([
        { type: "DISMISSED", reason: "We looked at the photos" },
      ]);
      expect((await feedbackOf(id, ravi)).replies).toEqual([]);
      expect(await notified(asha)).toContain("DISPUTE_DISMISSED");
      expect(await notified(ravi)).not.toContain("DISPUTE_DISMISSED");
      expect((await get("/admin/disputes", boss)).body.disputes).toEqual([]);
      expect((await get("/admin/disputes/decided", boss)).body).toMatchObject({
        total: 1,
        disputes: [{ id, decision: "DISMISSED" }],
      });
    });

    test("leaves the same person one more dispute, with something new", async () => {
      const id = await addDisputed();
      await decide(id, "dismiss");
      expect((await feedbackOf(id, asha)).nextDispute).toBe("IF_CHANGED");

      await answer(id, asha).expect(200);
      await answer(id, asha, { answer: "YES_FIXED" }).expect(201);
      await answer(id, asha).expect(201);
      expect(await disputeCount()).toBe(1);

      await answerWithPhoto(id, asha).expect(201);
      expect(await disputeCount()).toBe(2);
      expect(await openFlags(id)).toEqual(["DISPUTED"]);

      await decide(id, "dismiss");
      expect((await feedbackOf(id, asha)).nextDispute).toBe("NEVER");
      await answer(id, asha, { reason: "WRONG_PLACE" }).expect(201);
      expect(await disputeCount()).toBe(2);
      expect(await openFlags(id)).toEqual([]);
      const [listed] = (await get("/admin/disputes/decided", boss)).body
        .disputes;
      expect(listed.hasLaterAnswer).toBe(true);
      const { people } = await disputeOf(id);
      expect(people[0].answers.at(-1).reason).toBe("WRONG_PLACE");
    });

    test("does not stop the first dispute of another person", async () => {
      const id = await addDisputed();
      await decide(id, "dismiss");
      await answer(id, ravi).expect(201);
      expect(await disputeCount()).toBe(2);
      expect(await openFlags(id)).toEqual(["DISPUTED"]);
    });
  });

  describe("reopening", () => {
    test("records the cause, which the contractor reads and citizens do not", async () => {
      const id = await addDisputed();
      for (const body of [{ cause: undefined }, { causeReason: "" }]) {
        expect((await decide(id, "reopen", body)).status).toBe(400);
      }
      expect((await decide(id, "reopen")).status).toBe(200);

      expect(await query("SELECT cause, reason FROM repair_causes")).toEqual([
        { CAUSE: "POOR_REPAIR", REASON: "The filling sank" },
      ]);
      const { record } = (await get("/contractor/record", krishna)).body;
      expect(record.approved[0].returns).toEqual([
        {
          type: "DISPUTE",
          cause: "POOR_REPAIR",
          reason: "The filling sank",
        },
      ]);
      for (const path of [
        `/issues/${id}`,
        `/issues/${id}/feedback`,
        "/me/notifications",
      ]) {
        expect((await get(path, asha)).text).not.toMatch(/filling sank/);
      }
    });

    test("gives the same contractor a new job and keeps the history", async () => {
      const id = await addResolved();
      await answerWithPhoto(id, asha).expect(201);
      const refused = await decide(id, "reopen", { reason: "" });
      expect(refused.status).toBe(400);

      const reopened = await decide(id, "reopen");

      expect(reopened.status).toBe(200);
      expect(await statusOf(id)).toBe("IN_PROGRESS");
      expect(await openFlags(id)).toEqual([]);
      const { issue } = reopened.body;
      expect(issue).toMatchObject({ isPaused: false, isOverdue: false });
      expect(issue.submissions).toMatchObject([
        { state: "APPROVED", visits: [{ finding: "REPAIRED" }] },
      ]);
      expect(issue.dispute.decisions).toMatchObject([
        { decision: "SAME_CONTRACTOR", decidedBy: boss.user.fullName },
      ]);
      const jobs = await query(
        `SELECT contractor_id, assigned_by, repair_round,
                CASE WHEN ended_at IS NULL THEN 1 ELSE 0 END AS is_open
         FROM assignments ORDER BY id`,
      );
      const contractor = krishna.user.contractorId;
      expect(jobs).toEqual([
        {
          CONTRACTOR_ID: contractor,
          ASSIGNED_BY: patil.user.id,
          REPAIR_ROUND: 1,
          IS_OPEN: 0,
        },
        {
          CONTRACTOR_ID: contractor,
          ASSIGNED_BY: patil.user.id,
          REPAIR_ROUND: 2,
          IS_OPEN: 1,
        },
      ]);
      for (const person of [asha, ravi]) {
        expect(await notified(person)).toContain("ISSUE_REOPENED");
        const feedback = await feedbackOf(id, person);
        expect(feedback).toMatchObject({
          canAnswer: false,
          replies: [{ type: "REOPENED", reason: "We looked at the photos" }],
        });
      }
      expect(await notified(krishna)).toContain("JOB_REOPENED");
      expect(await notified(patil)).toContain("JOB_REOPENED");
      // Ravi was silent, which is no confirmation either.
      expect((await feedbackOf(id, ravi)).answer.answer).toBe("NO_RESPONSE");
      expect((await answer(id, ravi)).status).toBe(409);
    });

    test("shows the contractor the reasons and photos, but no names", async () => {
      const id = await addResolved();
      await answerWithPhoto(id, asha).expect(201);
      await answer(id, ravi, { reason: "WRONG_PLACE" }).expect(201);
      await answer(id, ravi, { answer: "YES_FIXED" }).expect(201);
      await decide(id, "reopen");

      const seen = await get(`/contractor/jobs/${id}`, krishna);
      const { reopening } = seen.body.job;
      expect(reopening).toMatchObject({
        reason: "We looked at the photos",
        answers: [{ reason: "STILL_THERE", photos: [{}] }],
      });
      expect(seen.text).not.toContain(asha.user.fullName);
      expect(seen.text).not.toContain(ravi.user.fullName);
      const { photoUrl } = reopening.answers[0].photos[0];
      expect((await get(photoUrl, krishna)).status).toBe(200);
      expect((await get(photoUrl, sai)).status).toBe(404);
    });

    test("can leave the contractor open", async () => {
      const id = await addDisputed();
      const reopened = await decide(id, "reopen", {
        decision: "NEW_ASSIGNMENT",
      });
      expect(reopened.status).toBe(200);
      expect(await statusOf(id)).toBe("ACKNOWLEDGED");
      expect(await openFlags(id)).toEqual([]);
      expect((await get("/contractor/jobs", krishna)).body.jobs).toEqual([]);

      await post(`/officer/issues/${id}/assign`, kale)
        .send({
          contractorId: sai.user.contractorId,
          deadline: addWorkingDays(dayInCity(new Date()), 3, "NORMAL", {
            weeklyDaysOff: ["SUNDAY"],
            periods: [],
          })!.day,
        })
        .expect(201);
      const { job } = (await get(`/contractor/jobs/${id}`, sai)).body;
      expect(job.reopening.answers).toMatchObject([{ reason: "STILL_THERE" }]);
      expect(job.submissions).toEqual([]);
    });

    test("is refused for a contractor who is not active", async () => {
      const id = await addDisputed();
      await change("UPDATE contractors SET is_active = 0 WHERE id = :id", {
        id: krishna.user.contractorId!,
      });
      expect((await decide(id, "reopen")).status).toBe(409);
      expect(await statusOf(id)).toBe("RESOLVED");
      expect(await openFlags(id)).toEqual(["DISPUTED"]);
      const other = { decision: "NEW_ASSIGNMENT" };
      expect((await decide(id, "reopen", other)).status).toBe(200);
    });

    test.each(["SAME_CONTRACTOR", "NEW_ASSIGNMENT"])(
      "tells every Admin if the Officer is gone (%s)",
      async (decision) => {
        const id = await addDisputed();
        await change("UPDATE users SET is_active = 0 WHERE id = :id", {
          id: patil.user.id,
        });
        expect((await decide(id, "reopen", { decision })).status).toBe(200);
        for (const person of [boss, chief]) {
          expect(await notified(person)).toContain("OFFICER_NEEDED");
        }
        expect(await notified(patil)).not.toContain("JOB_REOPENED");
      },
    );

    test("starts a new round of answers after the next repair", async () => {
      const id = await addDisputed();
      await decide(id, "reopen");
      await repairAndApprove(id);
      expect(await statusOf(id)).toBe("RESOLVED");
      expect(await feedbackOf(id, asha)).toMatchObject({
        canAnswer: true,
        answer: null,
        nextDispute: "ALWAYS",
      });
      await answer(id, asha).expect(201);
      expect((await disputeOf(id)).decisions).toMatchObject([
        { decision: "SAME_CONTRACTOR" },
        { decision: null },
      ]);
    });
  });

  describe("a re-inspection", () => {
    const visitPath = (reinspectionId: number) =>
      `/officer/reinspections/${reinspectionId}`;

    test("shows the Officer what is wrong, but no names", async () => {
      const id = await addResolved();
      await answerWithPhoto(id, asha).expect(201);
      const reinspectionId = await askReinspection(id);
      expect(await statusOf(id)).toBe("RESOLVED");
      expect(await notified(kale)).toContain("REINSPECTION_ASKED");
      expect(await notified(asha)).toContain("REINSPECTION_PLANNED");

      const list = await get("/officer/reinspections", kale);
      expect(list.body.reinspections).toMatchObject([
        {
          id,
          reinspectionId,
          waitingSince: expect.any(String),
          priority: expect.any(String),
          isWaitingLong: false,
          hasOwnVisit: false,
          otherStartedAt: null,
        },
      ]);
      const seen = await get(visitPath(reinspectionId), kale);
      expect(seen.body.reinspection).toMatchObject({
        reason: "We looked at the photos",
        isOwnVerification: false,
        answers: [{ reason: "STILL_THERE", photos: [{}] }],
      });
      expect(seen.text).not.toContain(asha.user.fullName);
      const { photoUrl } = seen.body.reinspection.answers[0].photos[0];
      expect((await get(photoUrl, kale)).status).toBe(200);
      expect((await get(visitPath(reinspectionId), boss)).status).toBe(403);
    });

    test("only warns the Officer who verified the repair", async () => {
      const id = await addDisputed();
      const reinspectionId = await askReinspection(id);
      const seen = await get(visitPath(reinspectionId), patil);
      expect(seen.body.reinspection.isOwnVerification).toBe(true);
      await sendPhoto(`${visitPath(reinspectionId)}/photos`, patil).expect(201);
      await post(`${visitPath(reinspectionId)}/finding`, patil)
        .send({ clientRequestId: randomUUID(), finding: "REPAIRED" })
        .expect(200);
    });

    test("returns the finding to the Admin", async () => {
      const id = await addDisputed();
      const reinspectionId = await askReinspection(id);
      expect((await decide(id, "reinspect")).status).toBe(409);
      const path = visitPath(reinspectionId);
      const finding = {
        clientRequestId: randomUUID(),
        finding: "NOT_REPAIRED",
        notes: "Broken again",
      };
      expect((await post(`${path}/finding`, kale).send(finding)).status).toBe(
        409,
      );
      await sendPhoto(`${path}/photos`, kale, FAR).expect(201);
      await post(`${path}/finding`, kale).send(finding).expect(200);
      await post(`${path}/finding`, kale).send(finding).expect(200);

      expect(await statusOf(id)).toBe("RESOLVED");
      expect(await notified(boss)).toContain("REINSPECTION_DONE");
      const dispute = await disputeOf(id);
      expect(dispute).toMatchObject({
        latest: { visitId: expect.any(Number) },
        waiting: { waitingFor: "DECISION" },
        decisions: [
          {
            reinspections: [
              {
                visits: [
                  {
                    finding: "NOT_REPAIRED",
                    isFarAway: true,
                    flags: [],
                    photos: [{ distanceM: 1112 }],
                  },
                ],
              },
            ],
          },
        ],
      });
      expect((await get(path, kale)).body.reinspection).toMatchObject({
        state: "FINISHED",
        visits: [{ finding: "NOT_REPAIRED", flags: [] }],
      });
      expect((await sendPhoto(`${path}/photos`, patil)).status).toBe(409);
      expect((await get("/officer/reinspections", kale)).body).toEqual({
        reinspections: [],
      });
      expect((await decide(id, "dismiss")).status).toBe(200);
    });

    test("blocks a dismissal, and a reopening cancels it", async () => {
      const id = await addDisputed();
      const reinspectionId = await askReinspection(id);
      const path = visitPath(reinspectionId);
      await sendPhoto(`${path}/photos`, kale).expect(201);

      expect((await decide(id, "dismiss")).status).toBe(409);
      expect((await decide(id, "reopen")).status).toBe(200);

      const late = await post(`${path}/finding`, kale).send({
        clientRequestId: randomUUID(),
        finding: "REPAIRED",
      });
      expect(late.status).toBe(409);
      expect(late.body.error.message).toMatch(/cancelled/);
      expect((await get(path, kale)).body.reinspection.state).toBe("CANCELLED");
      expect(await notified(kale)).toContain("REINSPECTION_CANCELLED");
      expect(await audited("REINSPECTION_CANCELLED")).toHaveLength(1);
    });

    test("follows the setting for the Officer who assigned the job", async () => {
      const strict: Config = {
        ...config,
        verification: { ...config.verification, assignerMayVerify: false },
      };
      const id = await addDisputed();
      app = createApp(strict);
      const reinspectionId = await askReinspection(id);
      expect((await get(visitPath(reinspectionId), patil)).status).toBe(404);
      expect((await get(visitPath(reinspectionId), kale)).status).toBe(200);
      const listFor = async (who: Account) =>
        (await get("/officer/reinspections", who)).body.reinspections;
      expect(await listFor(patil)).toEqual([]);
      expect(await listFor(kale)).toHaveLength(1);
      expect(await notified(patil)).not.toContain("REINSPECTION_ASKED");
    });
  });

  describe("a decision about something old", () => {
    test("is refused when a citizen has answered since", async () => {
      const id = await addDisputed();
      const { latest } = await disputeOf(id);
      await answer(id, ravi, { answer: "YES_FIXED" }).expect(201);
      for (const action of ["dismiss", "reopen", "reinspect"] as const) {
        const refused = await decide(id, action, latest);
        expect(refused.status).toBe(409);
        expect(refused.body.error.message).toMatch(/newer answer/);
      }
      expect(await openFlags(id)).toEqual(["DISPUTED"]);
    });

    test("is refused when an Officer has finished a visit since", async () => {
      const id = await addDisputed();
      const reinspectionId = await askReinspection(id);
      const { latest } = await disputeOf(id);
      const path = `/officer/reinspections/${reinspectionId}`;
      await sendPhoto(`${path}/photos`, kale).expect(201);
      await post(`${path}/finding`, kale)
        .send({ clientRequestId: randomUUID(), finding: "REPAIRED" })
        .expect(200);
      const refused = await decide(id, "reopen", latest);
      expect(refused.status).toBe(409);
      expect(refused.body.error.message).toMatch(/newer finding/);
    });

    test("of two Admins only the first counts", async () => {
      const id = await addDisputed();
      const { latest } = await disputeOf(id);
      const body = { ...latest, reason: "Looks good" };
      const results = await Promise.all([
        post(`/admin/disputes/${id}/dismiss`, boss).send(body),
        post(`/admin/disputes/${id}/reopen`, chief).send({
          ...CAUSE,
          ...body,
          decision: "SAME_CONTRACTOR",
        }),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
      expect(await audited("DISPUTE_DECIDED")).toHaveLength(1);
    });
  });

  test("an Admin is warned about the own approval, and it is logged once", async () => {
    const id = await addDisputed();
    expect((await disputeOf(id, chief)).isOwnApproval).toBe(false);
    expect(await audited("OWN_APPROVAL_DISPUTED")).toEqual([]);

    expect((await disputeOf(id, boss)).isOwnApproval).toBe(true);
    await disputeOf(id, boss);
    expect(await audited("OWN_APPROVAL_DISPUTED")).toMatchObject([
      { ACTOR_ID: boss.user.id },
    ]);

    expect((await decide(id, "dismiss")).status).toBe(200);
    expect(await audited("DISPUTE_DECIDED")).toMatchObject([
      {
        NEW_VALUE: "DISMISSED",
        REASON: "We looked at the photos",
        EVIDENCE_REFS: expect.stringContaining("own_approval"),
      },
    ]);
  });

  test("photos are shown only when they are safe to publish", async () => {
    const id = await addResolved();
    const path = `/issues/${id}/feedback/photos`;
    expect((await feedbackOf(id, asha)).photos).toEqual({
      before: `${path}/before`,
      after: null,
    });
    expect((await feedbackOf(id, ravi)).photos).toEqual({
      before: null,
      after: null,
    });
    expect((await get(`${path}/before`, asha)).status).toBe(200);
    expect((await get(`${path}/before`, ravi)).status).toBe(404);
    expect((await get(`${path}/after`, asha)).status).toBe(404);

    const marked = await query<{ ID: number }>(
      "SELECT id FROM issue_photos WHERE issue_id = :id",
      { id },
    );
    for (const { ID } of marked) {
      await post(`/officer/issues/${id}/photos/${ID}/publish`, patil).expect(
        200,
      );
    }
    for (const which of ["before", "after"]) {
      const shown = await get(`${path}/${which}`, ravi);
      expect(shown.status).toBe(200);
      expect(shown.headers["cache-control"]).toBe("no-store");
    }
    const seen = await get(`/issues/${id}/feedback`, ravi);
    expect(seen.text).not.toMatch(/Deep pothole|Krishna|Patil/);
  });

  describe("waiting too long", () => {
    // Noon on a working day, which is a Wednesday.
    function lastWednesday(): Date {
      let day = dayInCity(new Date());
      while (new Date(`${day}T12:00:00Z`).getUTCDay() !== 3) {
        day = previousDay(day);
      }
      return timeInCity(day, 12);
    }
    const remindedAt = (time: Date) =>
      runJob(
        lateWorkAlerts(config, () => time),
        "SEND_REMINDERS",
      );
    const counts = async ({ user }: Account) =>
      query(
        `SELECT dispute_count, recheck_count, overdue_count
         FROM notifications
         WHERE user_id = :id AND event_type = 'REMINDER' ORDER BY id`,
        { id: user.id },
      );

    test("adds a dispute to the summary of the Admins", async () => {
      const id = await addDisputed();
      const opened = lastWednesday();
      await change(
        "UPDATE disputes SET created_at = :time WHERE issue_id = :id",
        { id, time: opened },
      );
      await remindedAt(new Date(opened.getTime() + 2 * DAY_MS));
      expect(await counts(boss)).toEqual([]);

      await remindedAt(new Date(opened.getTime() + 3 * DAY_MS));
      const late = { DISPUTE_COUNT: 1, RECHECK_COUNT: 0, OVERDUE_COUNT: 0 };
      expect(await counts(boss)).toEqual([late]);
      expect(await counts(chief)).toEqual([late]);
      expect(await counts(kale)).toEqual([]);
      const { notifications } = (await get("/me/notifications", boss)).body;
      expect(notifications[0].lateCounts).toMatchObject({
        disputes: 1,
        reinspections: 0,
      });

      await decide(id, "dismiss");
      await remindedAt(new Date(opened.getTime() + 8 * DAY_MS));
      expect(await counts(boss)).toHaveLength(1);
    });

    test("adds a re-inspection to the summary of the Officers", async () => {
      const id = await addDisputed();
      await askReinspection(id);
      const asked = lastWednesday();
      await change("UPDATE reinspections SET created_at = :time", {
        time: asked,
      });
      const [listed] = (await get("/admin/disputes", boss)).body.disputes;
      expect(listed).toMatchObject({
        waitingFor: "VISIT",
        waitingSince: asked.toISOString(),
      });

      await remindedAt(new Date(asked.getTime() + 3 * DAY_MS));
      expect(await counts(kale)).toEqual([
        { DISPUTE_COUNT: 0, RECHECK_COUNT: 1, OVERDUE_COUNT: 0 },
      ]);
      expect(await counts(boss)).toEqual([]);
    });
  });
});
