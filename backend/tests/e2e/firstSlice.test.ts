import { randomUUID } from "node:crypto";
import request from "supertest";
import sharp from "sharp";
import { createApp } from "../../src/app";
import { closePool, query } from "../../src/db/pool";
import { reportChecks } from "../../src/jobs/reportChecks";
import { runNextJob } from "../../src/jobs/runJobs";
import { seed, seedAccounts } from "../../src/seed";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "../testDatabase";

const PASSWORD = "pothole 2027";
const OFFICER_PHONE = "9000000002";
const CITIZEN_PHONE = "9876543210";

const config = loadTestConfig();
const app = createApp(config);

beforeAll(async () => {
  jest.spyOn(console, "log").mockImplementation();
  await openTestDatabase();
  await deleteTestData();
  await seed(
    seedAccounts({
      SEED_ADMIN_PASSWORD: PASSWORD,
      SEED_OFFICER_PASSWORD: PASSWORD,
      SEED_CONTRACTOR_PASSWORD: PASSWORD,
    }),
  );
});

afterAll(async () => {
  jest.restoreAllMocks();
  await closePool();
});

async function login(phone: string): Promise<string> {
  const response = await request(app)
    .post("/auth/login")
    .send({ phone, password: PASSWORD });
  expect(response.status).toBe(200);
  return response.body.accessToken;
}

async function read(token: string, path: string) {
  const response = await request(app)
    .get(path)
    .set("Authorization", `Bearer ${token}`);
  expect(response.status).toBe(200);
  return response.body;
}

function takePhoto(): Promise<Buffer> {
  return sharp({
    create: { width: 60, height: 40, channels: 3, background: "gray" },
  })
    .jpeg()
    .toBuffer();
}

test("a report goes from the citizen to the officer and back", async () => {
  const registered = await request(app).post("/auth/register").send({
    fullName: "Asha Patil",
    phone: CITIZEN_PHONE,
    password: PASSWORD,
    privacyNoticeVersion: "2027-01",
  });
  expect(registered.status).toBe(201);
  const citizen = await login(CITIZEN_PHONE);

  // The phone is about 800 m north of the pin, with a good accuracy.
  const fields = {
    description: "Deep pothole near the bus stand",
    lat: "16.8524",
    lng: "74.5815",
    device_lat: "16.8596",
    device_lng: "74.5815",
    device_accuracy_m: "10",
    captured_at: "2027-01-04T10:15:00+05:30",
    device_time: "2027-01-04T10:16:00+05:30",
    client_request_id: randomUUID(),
  };
  const photo = await takePhoto();
  const submit = () =>
    request(app)
      .post("/issues")
      .set("Authorization", `Bearer ${citizen}`)
      .field(fields)
      .attach("photo", photo, "photo.jpg");

  const sent = await submit();
  const retried = await submit();
  expect(sent.status).toBe(201);
  expect(retried.status).toBe(200);
  expect(retried.body).toEqual(sent.body);
  const issueId: number = sent.body.issue.id;
  expect((await read(citizen, "/issues/mine")).issues).toHaveLength(1);
  expect(await query("SELECT id FROM issue_photos")).toHaveLength(1);

  const checks = reportChecks(config.locationCheck);
  while (await runNextJob(checks));
  expect(
    await query("SELECT job_type, state FROM jobs ORDER BY job_type"),
  ).toEqual([
    // The AI service has a loop of its own.
    { JOB_TYPE: "AI_CHECK", STATE: "QUEUED" },
    { JOB_TYPE: "COMPARE_TEXTS", STATE: "QUEUED" },
    { JOB_TYPE: "FIND_RELATED", STATE: "QUEUED" },
    { JOB_TYPE: "LOCATION_CHECK", STATE: "DONE" },
    { JOB_TYPE: "PHOTO_HASH_CHECK", STATE: "DONE" },
  ]);

  const officer = await login(OFFICER_PHONE);
  const queue = await read(officer, "/officer/queue");
  expect(queue.total).toBe(1);
  expect(queue.issues[0]).toMatchObject({
    id: issueId,
    status: "REPORTED",
    flags: [
      { type: "VALIDATION_PENDING", confirmation: null },
      { type: "LOCATION_MISMATCH", confirmation: null },
      { type: "SUSPICIOUS", confirmation: null },
    ],
  });

  const accepted = await request(app)
    .post(`/officer/issues/${issueId}/accept`)
    .set("Authorization", `Bearer ${officer}`);
  expect(accepted.status).toBe(200);
  expect((await read(officer, "/officer/queue")).total).toBe(0);

  const { issue } = await read(citizen, `/issues/${issueId}`);
  expect(issue).toMatchObject({
    status: "ACKNOWLEDGED",
    closure: null,
    timeline: [
      { status: "REPORTED", reason: null, changedAt: expect.any(String) },
      { status: "ACKNOWLEDGED", reason: null, changedAt: expect.any(String) },
    ],
  });
  expect(issue).not.toHaveProperty("flags");

  const { notifications } = await read(citizen, "/me/notifications");
  expect(notifications).toMatchObject([
    { issueId, eventType: "ISSUE_ACCEPTED" },
  ]);

  const audit = await query<{ ACTION: string }>(
    `SELECT a.actor_role, a.action, a.old_value, a.new_value, a.issue_id,
            u.phone
     FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
     ORDER BY a.id`,
  );
  const step = (
    role: string,
    phone: string | null,
    action: string,
    from: string | null,
    to: string | null,
    issue: number | null = null,
  ) => ({
    ACTOR_ROLE: role,
    PHONE: phone,
    ACTION: action,
    OLD_VALUE: from,
    NEW_VALUE: to,
    ISSUE_ID: issue,
  });
  const byCitizen = ["CITIZEN", CITIZEN_PHONE] as const;
  const byOfficer = ["OFFICER", OFFICER_PHONE] as const;
  const bySystem = ["SYSTEM", null] as const;
  expect(audit).toEqual([
    step(...bySystem, "ACCOUNT_CREATED", null, "ADMIN"),
    step(...bySystem, "ACCOUNT_CREATED", null, "OFFICER"),
    step(...bySystem, "ACCOUNT_CREATED", null, "CONTRACTOR"),
    step(...bySystem, "ACCOUNT_CREATED", null, "CONTRACTOR"),
    step(...bySystem, "ACCOUNT_CREATED", null, "CONTRACTOR"),
    step(...byCitizen, "ACCOUNT_CREATED", null, "CITIZEN"),
    step(...byCitizen, "LOGIN", null, null),
    step(...byCitizen, "ISSUE_REPORTED", null, "REPORTED", issueId),
    step(...bySystem, "FLAG_RAISED", null, "VALIDATION_PENDING", issueId),
    step(...bySystem, "FLAG_RAISED", null, "LOCATION_MISMATCH", issueId),
    step(...bySystem, "FLAG_RAISED", null, "SUSPICIOUS", issueId),
    step(...byOfficer, "LOGIN", null, null),
    step(...byOfficer, "STATUS_CHANGED", "REPORTED", "ACKNOWLEDGED", issueId),
  ]);
});
