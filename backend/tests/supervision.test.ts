import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import { toCsv } from "../src/admin/auditLog";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import type { AuditRecord } from "../src/db/auditLog";
import { insertIssue } from "../src/db/issues";
import { closePool, query, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { dayInCity, nextDay, previousDay } from "../src/domain/workingDays";
import { lateWorkAlerts } from "../src/jobs/lateWorkAlerts";
import { runNextJob } from "../src/jobs/runJobs";
import { scheduleEvery } from "../src/jobs/schedule";
import {
  admin,
  auditRows,
  citizen,
  createAndLogin,
  disable,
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

type Account = { user: User; accessToken: string; refreshToken: string };

const config = loadTestConfig();
const today = dayInCity(new Date());
const yesterday = previousDay(today);
const inAWeek = Array.from({ length: 7 }).reduce<string>(
  (day) => nextDay(day),
  today,
);

let app: Express;
let boss: Account;
let chief: Account;
let patil: Account;
let kale: Account;
let asha: Account;
let krishna: Account;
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
  boss = await createAndLogin(app, admin);
  chief = await createAndLogin(app, {
    ...admin,
    fullName: "Sunita Desai",
    phone: "9876543241",
  });
  patil = await createAndLogin(app, officer);
  kale = await createAndLogin(app, {
    ...officer,
    fullName: "Ravi Kale",
    phone: "9876543240",
  });
  asha = await createAndLogin(app, citizen);
  krishna = await createAndLogin(app, {
    role: "CONTRACTOR",
    fullName: "Nitin Jadhav",
    phone: "9876543230",
    password: PASSWORD,
    companyName: "Krishna Roadworks",
  });
});
afterEach(() => jest.restoreAllMocks());

function send(
  method: "get" | "post" | "patch" | "put" | "delete",
  url: string,
  body?: object,
  { accessToken }: Pick<Account, "accessToken"> = boss,
  on = app,
) {
  const call = request(on)[method](url);
  return call.auth(accessToken, { type: "bearer" }).send(body);
}

function change(sql: string, binds: Record<string, string | number> = {}) {
  return withTransaction((connection) => connection.execute(sql, binds));
}

async function addIssue(
  status: "REPORTED" | "ACKNOWLEDGED",
  priority: string | null = null,
) {
  const id = await withTransaction((connection) =>
    insertIssue(connection, {
      reporterId: asha.user.id,
      status,
      description: "Deep pothole",
      latitude: 16.8524,
      longitude: 74.5815,
    }),
  );
  await change(
    `INSERT INTO issue_status_history (issue_id, to_status, actor_id,
                                       actor_role, created_at)
     VALUES (:id, :status, :actor, 'OFFICER', SYSTIMESTAMP)`,
    { id, status, actor: patil.user.id },
  );
  if (priority) {
    await change("UPDATE issues SET priority = :priority WHERE id = :id", {
      id,
      priority,
    });
  }
  return id;
}

async function addJob(deadline = inAWeek, by = patil) {
  const id = await addIssue("ACKNOWLEDGED", "NORMAL");
  const assigned = await send(
    "post",
    `/officer/issues/${id}/assign`,
    { contractorId: krishna.user.contractorId, deadline: inAWeek },
    by,
  );
  expect(assigned.status).toBe(201);
  await change(
    `UPDATE deadline_events SET deadline_on = TO_DATE(:deadline, 'YYYY-MM-DD')
     WHERE assignment_id = (SELECT id FROM assignments WHERE issue_id = :id)`,
    { id, deadline },
  );
  return id;
}

async function start(id: number) {
  const started = await send(
    "post",
    `/contractor/jobs/${id}/start`,
    {},
    krishna,
  );
  expect(started.status).toBe(200);
}

async function submitRepair(id: number): Promise<number> {
  await start(id);
  const sent = await request(app)
    .post(`/contractor/jobs/${id}/submissions`)
    .auth(krishna.accessToken, { type: "bearer" })
    .field({
      client_request_id: randomUUID(),
      captured_at: new Date().toISOString(),
    })
    .attach("photos", photo, "photo.jpg");
  expect(sent.status).toBe(201);
  return sent.body.job.submissions.at(-1).id;
}

async function pause(id: number, by = patil) {
  const paused = await send(
    "post",
    `/officer/issues/${id}/deadline/pause`,
    { reason: "Heavy rain" },
    by,
  );
  expect(paused.status).toBe(200);
}

async function inbox(account: Account, eventType: string) {
  const { body } = await send(
    "get",
    "/me/notifications?pageSize=100",
    undefined,
    account,
  );
  return body.notifications.filter(
    (entry: { eventType: string }) => entry.eventType === eventType,
  );
}

const handOver = (
  from: Account,
  to: Account,
  reason = "On leave until Friday",
) =>
  send("post", `/admin/users/${from.user.id}/hand-over`, {
    officerId: to.user.id,
    reason,
  });

test("only an Admin can use these addresses", async () => {
  const id = await addJob(yesterday);
  const paths: ["get" | "post" | "patch", string][] = [
    ["get", "/admin/overview"],
    ["get", "/admin/issues?list=REPORTED"],
    ["get", "/admin/jobs"],
    ["get", "/admin/escalations"],
    ["get", `/admin/escalations/${id}`],
    ["post", `/admin/escalations/${id}/request-action`],
    ["post", `/admin/escalations/${id}/interventions`],
    ["post", `/admin/escalations/${id}/deadline`],
    ["post", `/admin/escalations/${id}/reassign`],
    ["get", "/admin/audit-log"],
    ["post", "/admin/audit-log/export"],
    ["get", "/admin/users"],
    ["post", `/admin/users/${kale.user.id}/reset-password`],
    ["post", `/admin/users/${patil.user.id}/hand-over`],
    ["post", `/admin/contractors/${krishna.user.contractorId}/reset-password`],
    ["get", `/admin/contractors/${krishna.user.contractorId}/sessions`],
    [
      "post",
      `/admin/contractors/${krishna.user.contractorId}/sessions/end-all`,
    ],
    ["post", `/admin/contractors/${krishna.user.contractorId}/sessions/1/end`],
  ];
  for (const [method, url] of paths) {
    for (const account of [patil, krishna, asha]) {
      expect((await send(method, url, {}, account)).status).toBe(403);
    }
    expect((await request(app)[method](url)).status).toBe(401);
  }
});

describe("handing over open jobs", () => {
  test("moves every job, keeps who assigned it and tells the new Officer once", async () => {
    const jobs = [await addJob(), await addJob()];
    const other = await addJob(inAWeek, kale);

    const response = await handOver(patil, kale);

    expect(response.body).toEqual({ jobs: 2 });
    expect(
      await query(
        `SELECT issue_id, assigned_by, officer_id FROM assignments ORDER BY id`,
      ),
    ).toEqual([
      ...jobs.map((id) => ({
        ISSUE_ID: id,
        ASSIGNED_BY: patil.user.id,
        OFFICER_ID: kale.user.id,
      })),
      { ISSUE_ID: other, ASSIGNED_BY: kale.user.id, OFFICER_ID: kale.user.id },
    ]);
    expect(await inbox(kale, "JOBS_HANDED_OVER")).toEqual([
      expect.objectContaining({
        jobCount: 2,
        issueId: null,
        message: "On leave until Friday",
      }),
    ]);
    const audited = await auditRows("JOB_HANDED_OVER");
    expect(audited).toHaveLength(2);
    expect(audited[0]).toMatchObject({
      ACTOR_ID: boss.user.id,
      OLD_VALUE: patil.user.fullName,
      NEW_VALUE: kale.user.fullName,
    });

    await start(jobs[0]);
    expect(await inbox(kale, "WORK_STARTED")).toHaveLength(1);
    expect(await inbox(patil, "WORK_STARTED")).toHaveLength(0);
  });

  test("whoever assigned the job still may not check the repair, if the setting says so", async () => {
    const strict = createApp({
      ...config,
      verification: { ...config.verification, assignerMayVerify: false },
    });
    const id = await addJob();
    await submitRepair(id);
    await handOver(patil, kale);

    const visits = async (account: Account) =>
      (await send("get", "/officer/visits", undefined, account, strict)).body
        .visits.length;
    expect(await visits(patil)).toBe(0);
    expect(await visits(kale)).toBe(1);
  });

  test("needs another active Officer, a reason and at least one job", async () => {
    await addJob();
    const url = `/admin/users/${patil.user.id}/hand-over`;
    const officerId = kale.user.id;

    expect((await send("post", url, { officerId })).status).toBe(400);
    for (const to of [patil, chief, asha]) {
      expect((await handOver(patil, to)).status).toBe(409);
    }
    expect((await handOver(kale, patil)).status).toBe(409);
    expect((await handOver(asha, kale)).status).toBe(404);
    await disable(kale.user.id);
    expect((await handOver(patil, kale)).status).toBe(409);
    expect(await auditRows("JOB_HANDED_OVER")).toEqual([]);
  });

  test("works for an Officer who is no longer active", async () => {
    await addJob();
    await send("patch", `/admin/users/${patil.user.id}`, { isActive: false });
    const { body } = await send("get", "/admin/users");
    expect(
      body.staff.find(({ id }: User) => id === patil.user.id),
    ).toMatchObject({ isActive: false, openJobs: 1 });

    expect((await handOver(patil, kale)).body).toEqual({ jobs: 1 });
  });
});

describe("ending sessions", () => {
  const url = () => `/admin/contractors/${krishna.user.contractorId}`;
  const jobsStatus = async (accessToken: string) =>
    (await send("get", "/contractor/jobs", undefined, { accessToken })).status;
  const refreshStatus = async (refreshToken: string) =>
    (await request(app).post("/auth/refresh").send({ refreshToken })).status;

  test("ending all sessions blocks access tokens at once", async () => {
    const second = await login(app, krishna.user.phone);
    expect((await send("get", `${url()}/sessions`)).body.sessions).toHaveLength(
      2,
    );

    const ended = await send("post", `${url()}/sessions/end-all`);

    expect(ended.body.sessions).toEqual([]);
    for (const { accessToken, refreshToken } of [krishna, second]) {
      expect(await jobsStatus(accessToken)).toBe(401);
      expect(await refreshStatus(refreshToken)).toBe(401);
    }
    const again = await login(app, krishna.user.phone);
    expect(await jobsStatus(again.accessToken)).toBe(200);
    expect(await auditRows("ALL_SESSIONS_ENDED")).toHaveLength(1);
  });

  test("ending one session leaves the others, and its access token until it expires", async () => {
    const second = await login(app, krishna.user.phone);
    await refreshStatus(second.refreshToken);
    const { sessions } = (await send("get", `${url()}/sessions`)).body;
    expect(sessions[0]).toEqual({
      id: expect.any(Number),
      startedAt: expect.any(String),
      lastUsedAt: expect.any(String),
      endsAt: expect.any(String),
    });

    const end = `${url()}/sessions/${sessions[0].id}/end`;
    expect((await send("post", end)).body.sessions).toHaveLength(1);

    expect(await refreshStatus(second.refreshToken)).toBe(401);
    expect(await refreshStatus(krishna.refreshToken)).toBe(200);
    expect(await jobsStatus(second.accessToken)).toBe(200);
    expect((await send("post", end)).status).toBe(404);
  });

  test("a session of another account cannot be ended here", async () => {
    const [{ ID }] = await query<{ ID: number }>(
      "SELECT id FROM refresh_tokens WHERE user_id = :id",
      { id: patil.user.id },
    );
    expect((await send("post", `${url()}/sessions/${ID}/end`)).status).toBe(
      404,
    );
    expect(await refreshStatus(patil.refreshToken)).toBe(200);
  });

  test("a login that began before all sessions were ended does not count", async () => {
    await change(
      `UPDATE users SET tokens_valid_from = SYSTIMESTAMP + INTERVAL '1' MINUTE
       WHERE id = :id`,
      { id: krishna.user.id },
    );
    const response = await request(app)
      .post("/auth/login")
      .send({ phone: krishna.user.phone, password: PASSWORD });
    expect(response.status).toBe(401);
  });
});

describe("resetting a password", () => {
  const reset = (account: Account, by = boss) =>
    send("post", `/admin/users/${account.user.id}/reset-password`, {}, by);
  const loginWith = (phone: string, password: string) =>
    request(app).post("/auth/login").send({ phone, password });

  test("shows a new password once and ends every session", async () => {
    const output = (["log", "info", "warn", "error"] as const).map((name) =>
      jest.spyOn(console, name).mockImplementation(),
    );
    const response = await reset(patil);

    const { temporaryPassword } = response.body;
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(temporaryPassword).toMatch(/^[a-z]{4}-[2-9]{4}-[a-z]{4}-[2-9]{4}$/);
    expect((await reset(patil)).body.temporaryPassword).not.toBe(
      temporaryPassword,
    );
    expect((await send("get", "/officer/queue", undefined, patil)).status).toBe(
      401,
    );
    expect((await loginWith(patil.user.phone, PASSWORD)).status).toBe(401);
    expect((await loginWith(patil.user.phone, temporaryPassword)).status).toBe(
      401,
    );

    const last = (await reset(patil)).body.temporaryPassword;
    expect((await loginWith(patil.user.phone, last)).status).toBe(200);
    const [{ PASSWORD_HASH }] = await query<{ PASSWORD_HASH: string }>(
      "SELECT password_hash FROM users WHERE id = :id",
      { id: patil.user.id },
    );
    expect(PASSWORD_HASH).toMatch(/^\$2b\$/);
    const log = JSON.stringify(await query("SELECT * FROM audit_log"));
    expect(log).not.toContain(last);
    expect(
      JSON.stringify(output.flatMap((spy) => spy.mock.calls)),
    ).not.toContain(last);
    expect(await auditRows("PASSWORD_RESET")).toHaveLength(3);
  });

  test("tells every other active Admin when it is an Admin", async () => {
    const third = await createAndLogin(app, {
      ...admin,
      fullName: "Anil Pawar",
      phone: "9876543242",
    });
    await reset(chief);

    expect(await inbox(third, "ADMIN_PASSWORD_RESET")).toEqual([
      expect.objectContaining({
        message: "Meera Joshi reset the password of Sunita Desai.",
      }),
    ]);
    expect(await inbox(boss, "ADMIN_PASSWORD_RESET")).toEqual([]);
    await reset(patil);
    expect(await inbox(third, "ADMIN_PASSWORD_RESET")).toHaveLength(1);
  });

  test("works for a contractor, and not for a citizen or the own account", async () => {
    const response = await send(
      "post",
      `/admin/contractors/${krishna.user.contractorId}/reset-password`,
    );
    const { temporaryPassword } = response.body;
    expect(
      (await loginWith(krishna.user.phone, temporaryPassword)).status,
    ).toBe(200);
    expect(
      (await send("get", "/contractor/jobs", undefined, krishna)).status,
    ).toBe(401);
    expect((await reset(boss)).status).toBe(409);
    expect((await reset(asha)).status).toBe(404);
    expect((await reset(krishna)).status).toBe(404);
    expect(
      (await send("post", "/admin/contractors/999999/reset-password")).status,
    ).toBe(404);
  });
});

test("one active Admin remains when two deactivate each other at once", async () => {
  for (const body of [{ isActive: false }, { role: "OFFICER" }]) {
    const results = await Promise.all([
      send("patch", `/admin/users/${chief.user.id}`, body, boss),
      send("patch", `/admin/users/${boss.user.id}`, body, chief),
    ]);

    const statuses = results.map(({ status }) => status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(
      await query(
        "SELECT id FROM users WHERE role = 'ADMIN' AND is_active = 1",
      ),
    ).toHaveLength(1);
    await change(
      "UPDATE users SET is_active = 1, role = 'ADMIN' WHERE id IN (:a, :b)",
      { a: boss.user.id, b: chief.user.id },
    );
    boss = { ...boss, ...(await login(app, boss.user.phone)) };
    chief = { ...chief, ...(await login(app, chief.user.phone)) };
  }
});

describe("the audit log", () => {
  const list = async (filter: string) =>
    (await send("get", `/admin/audit-log?pageSize=100&${filter}`)).body;

  test("can be filtered by day, person, role, action and issue", async () => {
    const id = await addJob();
    const actions = async (filter: string) =>
      (await list(filter)).entries.map(
        ({ action }: { action: string }) => action,
      );

    expect(await actions(`issue=${id}`)).toEqual(["JOB_ASSIGNED"]);
    expect(await actions(`person=${patil.user.id}`)).toEqual([
      "JOB_ASSIGNED",
      "LOGIN",
    ]);
    expect(await actions("role=SYSTEM&action=LOGIN")).toEqual([]);
    expect(await actions("role=CONTRACTOR")).toEqual(["LOGIN"]);
    expect(await actions(`citizen=${asha.user.id}`)).toEqual(["LOGIN"]);
    expect(await actions(`citizen=${patil.user.id}`)).toEqual([]);
    expect(await actions(`action=JOB_ASSIGNED&from=${today}`)).toHaveLength(1);
    expect(await actions(`to=${yesterday}`)).toEqual([]);
    for (const wrong of [
      "action=NOTHING",
      "from=1.1.2027",
      "name=Asha",
      `from=${today}&to=${yesterday}`,
    ]) {
      expect((await send("get", `/admin/audit-log?${wrong}`)).status).toBe(400);
    }
  });

  test("shows no citizen names, phone numbers or places, also in the export", async () => {
    const reported = await request(app)
      .post("/issues")
      .auth(asha.accessToken, { type: "bearer" })
      .field({
        client_request_id: randomUUID(),
        description: "Deep pothole",
        lat: "16.8524",
        lng: "74.5815",
        captured_at: new Date().toISOString(),
      })
      .attach("photo", photo, "photo.jpg");
    expect(reported.status).toBe(201);
    await send("patch", `/admin/users/${asha.user.id}`, { isActive: false });

    const page = JSON.stringify(await list(""));
    const exported = await send("post", "/admin/audit-log/export", {});

    expect(exported.status).toBe(200);
    expect(exported.headers["content-type"]).toContain("text/csv");
    for (const text of [page, exported.text]) {
      expect(text).toContain("ISSUE_REPORTED");
      expect(text).toContain("Ravi Kulkarni");
      expect(text).toContain("Krishna Roadworks");
      expect(text).not.toContain("Asha");
      expect(text).not.toMatch(/[6-9]\d{9}/);
      expect(text).not.toMatch(/16\.85|74\.58/);
    }
  });

  test("an export keeps the filters, is audited and has a limit", async () => {
    const exportRows = (filter: object) =>
      send("post", "/admin/audit-log/export", filter);

    const { text } = await exportRows({ role: "OFFICER", action: "LOGIN" });

    expect(text.trim().split("\r\n")).toHaveLength(3);
    expect(await auditRows("AUDIT_EXPORTED")).toMatchObject([
      { ACTOR_ID: boss.user.id, NEW_VALUE: "2 entries" },
    ]);
    await change(
      `INSERT INTO audit_log (actor_role, action, entity_type, created_at)
       SELECT 'SYSTEM', 'LOGIN', 'USER', SYSTIMESTAMP FROM dual
       CONNECT BY LEVEL <= 10001`,
    );
    const refused = await exportRows({ role: "SYSTEM" });
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain("shorter period");
    expect(await auditRows("AUDIT_EXPORTED")).toHaveLength(1);
  });

  test("the export is safe to open in a spreadsheet", () => {
    const record: AuditRecord = {
      id: 1,
      at: new Date("2027-01-01T20:00:00Z"),
      actor: { id: null, role: "SYSTEM", name: null },
      action: "FAILED_LOGIN_BURST",
      issueId: 7,
      subject: { type: "USER", id: 3, role: "CITIZEN", name: null },
      oldValue: "-1",
      newValue: '=HYPERLINK("x")',
      reason: "रस्ता खराब, कडा\nतुटल्या",
      evidenceRefs: "ip:10.0.0.1",
    };
    const csv = toCsv([record]);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"2027-01-02 01:30:00"');
    expect(csv).toContain('"SMKC-000007"');
    expect(csv).toContain('"CITIZEN 3"');
    expect(csv).toContain('"\'-1"');
    expect(csv).toContain('"\'=HYPERLINK(""x"")"');
    expect(csv).toContain("रस्ता खराब, कडा\nतुटल्या");
    expect(csv).not.toContain("10.0.0.1");
  });

  test("the API cannot change or delete an entry", async () => {
    const before = await query("SELECT * FROM audit_log ORDER BY id");
    const [{ ID }] = before as { ID: number }[];
    for (const method of ["post", "put", "patch", "delete"] as const) {
      for (const url of ["/admin/audit-log", `/admin/audit-log/${ID}`]) {
        const { status } = await send(method, url, { reason: "changed" });
        expect(status).toBe(404);
      }
    }
    expect(await query("SELECT * FROM audit_log ORDER BY id")).toEqual(before);
  });

  test("no code or migration changes or deletes an entry", () => {
    const files = ["../src", "../migrations"].flatMap((folder) => {
      const root = path.join(__dirname, folder);
      return readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((name) => /\.(ts|sql)$/.test(name))
        .map((name) => readFileSync(path.join(root, name), "utf8"));
    });
    const changes =
      /\b(UPDATE|DELETE(\s+FROM)?|MERGE\s+INTO|TRUNCATE\s+TABLE|DROP\s+TABLE)\s+audit_log\b/i;

    expect(files.length).toBeGreaterThan(100);
    expect("DELETE FROM audit_log").toMatch(changes);
    expect(files.filter((text) => changes.test(text))).toEqual([]);
  });
});

describe("the overview", () => {
  async function addEverything() {
    await addIssue("REPORTED");
    await addIssue("REPORTED");
    await addIssue("ACKNOWLEDGED");
    await addIssue("ACKNOWLEDGED", "HIGH");
    const closed = await addIssue("REPORTED");
    await change(
      `UPDATE issues SET closure_type = 'REJECTED', closure_reason = 'Other',
              closed_by = :officer, closed_at = SYSTIMESTAMP WHERE id = :id`,
      { id: closed, officer: patil.user.id },
    );
    await addJob();
    await start(await addJob(yesterday));
    await addJob(yesterday, kale);
    await pause(await addJob(yesterday));
    await submitRepair(await addJob());
  }

  test("every number is the length of the list behind it", async () => {
    await addEverything();
    const { body } = await send("get", "/admin/overview");

    expect(body.statuses).toEqual({
      REPORTED: 2,
      ACKNOWLEDGED: 5,
      IN_PROGRESS: 2,
      RESOLVED: 0,
      CLOSED: 1,
    });
    expect(body.queues).toMatchObject({
      TO_PRIORITISE: { count: 1 },
      TO_ASSIGN: { count: 1 },
      WAITING_VISIT: { count: 1, oldest: expect.any(String) },
      WAITING_RECHECK: { count: 0, oldest: null },
    });
    const counts = { ...body.statuses };
    for (const [name, { count }] of Object.entries<{ count: number }>(
      body.queues,
    )) {
      counts[name] = count;
    }
    for (const [name, count] of Object.entries(counts)) {
      const list = await send("get", `/admin/issues?list=${name}&pageSize=1`);
      expect([name, list.body.total]).toEqual([name, count]);
      expect(list.body.issues).toHaveLength(Math.min(count as number, 1));
      if (body.queues[name]) {
        expect(list.body.issues[0]?.since ?? null).toBe(
          body.queues[name].oldest,
        );
      }
    }

    const repairs = await send("get", "/admin/repairs");
    expect(repairs.body.repairs).toHaveLength(body.decisions.count);
    const disputes = await send("get", "/admin/disputes");
    expect(disputes.body.disputes).toHaveLength(body.disputes.count);

    const groups: [string, { jobs: Record<string, number> }][] = [
      ["", body],
      ...body.officers.map((own: { id: number }) => [`officer=${own.id}`, own]),
      ...body.contractors.map((own: { id: number }) => [
        `contractor=${own.id}`,
        own,
      ]),
    ];
    for (const [filter, { jobs }] of groups) {
      for (const [name, count] of Object.entries(jobs)) {
        const list = await send("get", `/admin/jobs?list=${name}&${filter}`);
        expect([filter, name, list.body.jobs.length]).toEqual([
          filter,
          name,
          count,
        ]);
      }
    }
  });

  test("overdue means past the deadline while the clock runs", async () => {
    await addEverything();
    const { jobs, officers } = (await send("get", "/admin/overview")).body;

    expect(jobs).toEqual({
      OPEN: 5,
      NOT_STARTED: 3,
      OVERDUE: 2,
      OVERDUE_PAUSED: 1,
      SUBMITTED: 1,
      NO_OFFICER: 0,
    });
    const escalations = (await send("get", "/admin/escalations")).body;
    expect(escalations.overdue).toHaveLength(2);
    expect(escalations.paused).toHaveLength(1);
    expect(
      officers.map(
        (own: { fullName: string; jobs: Record<string, number> }) => [
          own.fullName,
          own.jobs.OPEN,
          own.jobs.OVERDUE,
        ],
      ),
    ).toEqual([
      ["Ravi Kale", 1, 1],
      ["Ravi Kulkarni", 4, 1],
    ]);
  });

  test("the number in the daily summary is the same", async () => {
    await addEverything();
    jest.spyOn(console, "log").mockImplementation();
    const handlers = lateWorkAlerts(config);
    const run = async () => {
      await change("DELETE FROM jobs");
      await scheduleEvery(
        15,
        ["CHECK_DEADLINES", "SEND_REMINDERS"],
        3,
      )(new Date());
      while (await runNextJob(handlers)) {
        // Runs until nothing is left.
      }
    };
    await run();
    await change(
      "UPDATE issue_flags SET created_at = created_at - INTERVAL '7' DAY",
    );
    await change(
      "UPDATE notifications SET created_at = created_at - INTERVAL '7' DAY",
    );
    await run();

    const [reminder] = await inbox(boss, "REMINDER");
    // On a Sunday nobody gets a summary.
    if (new Date(`${today}T00:00:00Z`).getUTCDay() !== 0) {
      expect(reminder.lateCounts.overdue).toBe(2);
    }
  });
});

describe("escalations", () => {
  const url = (id: number) => `/admin/escalations/${id}`;
  const load = async (id: number) => {
    const { body } = await send("get", url(id));
    const { jobId, officer: own, deadline, isPaused } = body.issue;
    return {
      issue: body.issue,
      seen: { jobId, officerId: own.id, deadline, isPaused },
    };
  };
  const open = createApp({
    ...config,
    supervision: { adminMayChangeJobs: true },
  });

  test("the responsible Officer is asked to act, and the history keeps it", async () => {
    const id = await addJob(yesterday);
    const { seen } = await load(id);

    const asked = await send("post", `${url(id)}/request-action`, {
      seen,
      reason: "Please call the contractor today",
    });
    const noted = await send("post", `${url(id)}/interventions`, {
      seen,
      reason: "Spoke with the company",
    });

    expect(asked.status).toBe(200);
    expect(await inbox(patil, "ACTION_REQUESTED")).toEqual([
      expect.objectContaining({
        issueId: id,
        message: "Please call the contractor today",
      }),
    ]);
    expect(
      noted.body.issue.history.map(({ action }: { action: string }) => action),
    ).toEqual(["INTERVENTION_RECORDED", "ACTION_REQUESTED", "JOB_ASSIGNED"]);
    expect(
      (await send("post", `${url(id)}/interventions`, { seen })).status,
    ).toBe(400);
  });

  test("a job that changed or is not overdue is refused", async () => {
    const late = await addJob(yesterday);
    const { seen } = await load(late);
    await handOver(patil, kale);
    const act = (id: number, shown: object) =>
      send("post", `${url(id)}/interventions`, {
        seen: shown,
        reason: "Spoke with the company",
      });

    expect((await act(late, seen)).status).toBe(409);
    expect((await act(late, (await load(late)).seen)).status).toBe(200);
    const inTime = await addJob();
    expect((await act(inTime, (await load(inTime)).seen)).status).toBe(409);
    expect((await send("get", url(await addIssue("REPORTED")))).status).toBe(
      404,
    );
  });

  test("an Officer who is not active cannot be asked", async () => {
    const id = await addJob(yesterday);
    await disable(patil.user.id);
    const { issue, seen } = await load(id);

    expect(issue.officer.isActive).toBe(false);
    const asked = await send("post", `${url(id)}/request-action`, {
      seen,
      reason: "Please act",
    });
    expect(asked.status).toBe(409);
  });

  test("an Admin may not change jobs unless the setting allows it", async () => {
    const id = await addJob(yesterday);
    const { issue, seen } = await load(id);
    expect(issue.change).toBeNull();

    const extend = { seen, deadline: inAWeek, reason: "Heavy rain" };
    const reassign = { ...extend, contractorId: krishna.user.contractorId };
    expect((await send("post", `${url(id)}/deadline`, extend)).status).toBe(
      403,
    );
    expect((await send("post", `${url(id)}/reassign`, reassign)).status).toBe(
      403,
    );
    expect((await load(id)).issue.deadline).toBe(yesterday);
  });

  test("with the setting, the responsible Officer stays and is told", async () => {
    const sai = await createAccount(
      {
        role: "CONTRACTOR",
        fullName: "Amit Shah",
        phone: "9876543231",
        password: PASSWORD,
        companyName: "Sai Constructions",
      },
      "SYSTEM",
    );
    const id = await addJob(yesterday);
    const { seen } = await load(id);
    const act = (action: string, body: object) =>
      send("post", `${url(id)}/${action}`, body, boss, open);

    const earlier = {
      seen,
      deadline: previousDay(yesterday),
      reason: "Too early",
    };
    expect((await act("deadline", earlier)).status).toBe(409);
    const reassigned = await act("reassign", {
      seen,
      contractorId: sai.contractorId,
      deadline: today,
      reason: "No answer from the company",
    });

    expect(reassigned.body.issue).toMatchObject({
      contractor: { companyName: "Sai Constructions" },
      officer: { id: patil.user.id },
      assignedBy: boss.user.fullName,
    });
    expect(await inbox(patil, "ADMIN_REASSIGNED")).toHaveLength(1);

    await change(
      `UPDATE deadline_events SET deadline_on = TO_DATE(:day, 'YYYY-MM-DD')`,
      { day: yesterday },
    );
    const extended = await act("deadline", {
      seen: (await load(id)).seen,
      deadline: inAWeek,
      reason: "Heavy rain",
    });
    expect(extended.body.issue).toMatchObject({
      deadline: inAWeek,
      isOverdue: false,
    });
    expect(await inbox(patil, "ADMIN_MOVED_DEADLINE")).toHaveLength(1);
    expect(await auditRows("DEADLINE_EXTENDED")).toMatchObject([
      { ACTOR_ROLE: "ADMIN" },
    ]);
  });
});
