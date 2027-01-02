import { createHash, randomUUID } from "node:crypto";
import type { Express } from "express";
import request from "supertest";
import sharp from "sharp";
import { createApp } from "../src/app";
import * as issuePhotos from "../src/db/issuePhotos";
import { closePool, query, withTransaction } from "../src/db/pool";
import { metresOutsideCity } from "../src/domain/cityBoundary";
import {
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

const SANGLI = { lat: 16.8524, lng: 74.5815 };
const METRES_PER_DEGREE = 111_195;

const neighbour = { ...citizen, fullName: "Sunil More", phone: "9876543220" };

type Fields = Record<string, string | number>;

let app: Express;
let jpeg: Buffer;
let token: string;
let reporterId: number;

beforeAll(async () => {
  await openTestDatabase();
  jpeg = await createPhoto().jpeg().toBuffer();
});
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(loadTestConfig());
  const login = await createAndLogin(app, citizen);
  token = login.accessToken;
  reporterId = login.user.id;
});

afterEach(() => jest.restoreAllMocks());

function createPhoto() {
  return sharp({
    create: {
      width: 640,
      height: 480,
      channels: 3,
      background: "grey",
      noise: { type: "gaussian", mean: 128, sigma: 30 },
    },
  });
}

function reportFields(changes: Fields = {}): Fields {
  return {
    description: "Deep pothole near the bus stand",
    ...SANGLI,
    client_request_id: randomUUID(),
    ...changes,
  };
}

function report(fields: Fields, photo: Buffer | null = jpeg, as = token) {
  const call = request(app).post("/issues").auth(as, { type: "bearer" });
  for (const [name, value] of Object.entries(fields)) {
    call.field(name, value);
  }
  return photo ? call.attach("photo", photo, "photo.jpg") : call;
}

function get(path: string, as = token) {
  return request(app).get(path).auth(as, { type: "bearer" });
}

function support(id: number, as: string) {
  return request(app)
    .post(`/issues/${id}/support`)
    .auth(as, { type: "bearer" });
}

async function createIssue(changes: Fields = {}, as = token) {
  const response = await report(reportFields(changes), jpeg, as);
  expect(response.status).toBe(201);
  return response.body.issue.id as number;
}

async function updateIssue(id: number, assignment: string) {
  await withTransaction((connection) =>
    connection.execute(`UPDATE issues SET ${assignment} WHERE id = :id`, {
      id,
    }),
  );
}

async function rejectIssue(id: number, reason: string) {
  await withTransaction((connection) =>
    connection.execute(
      `UPDATE issues SET closure_type = 'REJECTED', closure_reason = :reason,
         closed_by = reporter_id, closed_at = SYSTIMESTAMP
       WHERE id = :id`,
      { id, reason },
    ),
  );
}

async function countRows() {
  const [counts] = await query<Record<string, number>>(
    `SELECT (SELECT COUNT(*) FROM issues) AS issues,
            (SELECT COUNT(*) FROM issue_photos) AS photos,
            (SELECT COUNT(*) FROM issue_status_history) AS history,
            (SELECT COUNT(*) FROM issue_flags) AS flags,
            (SELECT COUNT(*) FROM idempotency_keys) AS request_ids,
            (SELECT COUNT(*) FROM jobs) AS jobs,
            (SELECT COUNT(*) FROM audit_log WHERE issue_id IS NOT NULL) AS audit_rows
     FROM dual`,
  );
  return counts;
}

const NOTHING = {
  ISSUES: 0,
  PHOTOS: 0,
  HISTORY: 0,
  FLAGS: 0,
  REQUEST_IDS: 0,
  JOBS: 0,
  AUDIT_ROWS: 0,
};

describe("POST /issues", () => {
  test("saves a valid report", async () => {
    const response = await report(
      reportFields({
        description: "बस स्थानकाजवळ मोठा खड्डा",
        device_lat: 16.8525,
        device_lng: 74.5816,
        device_accuracy_m: 12.5,
        captured_at: "2026-12-30T10:15:00+05:30",
        device_time: "2026-12-30T10:16:00+05:30",
      }),
    );

    expect(response.status).toBe(201);
    const { issue } = response.body;
    expect(issue).toEqual({
      id: expect.any(Number),
      reference: `SMKC-${String(issue.id).padStart(6, "0")}`,
      status: "REPORTED",
      isBeingChecked: false,
      description: "बस स्थानकाजवळ मोठा खड्डा",
      latitude: SANGLI.lat,
      longitude: SANGLI.lng,
      voice: null,
      supportCount: 0,
      closure: null,
      photoUrl: `/issues/${issue.id}/photo`,
      thumbnailUrl: `/issues/${issue.id}/thumbnail`,
      createdAt: expect.any(String),
      lastUpdateAt: issue.timeline[0].changedAt,
      isPhotoBeingChecked: true,
      photoDoubt: null,
      isSiteCheckPlanned: false,
      questions: [],
      rejection: null,
      timeline: [
        { status: "REPORTED", reason: null, changedAt: expect.any(String) },
      ],
    });

    const [photo] = await query<Record<string, unknown>>(
      `SELECT mime_type, size_bytes, sha256, captured_at, device_time,
              received_at, latitude, longitude, accuracy_m
       FROM issue_photos`,
    );
    expect(photo).toMatchObject({
      MIME_TYPE: "image/jpeg",
      SIZE_BYTES: jpeg.length,
      SHA256: createHash("sha256").update(jpeg).digest("hex"),
      CAPTURED_AT: new Date("2026-12-30T04:45:00Z"),
      DEVICE_TIME: new Date("2026-12-30T04:46:00Z"),
      LATITUDE: 16.8525,
      LONGITUDE: 74.5816,
      ACCURACY_M: 12.5,
    });
    const age = Date.now() - (photo.RECEIVED_AT as Date).getTime();
    expect(Math.abs(age)).toBeLessThan(60_000);
  });

  test("queues the later checks and writes the audit log", async () => {
    const id = await createIssue();

    expect(
      await query("SELECT job_type, state, attempts FROM jobs ORDER BY id"),
    ).toEqual([
      { JOB_TYPE: "LOCATION_CHECK", STATE: "QUEUED", ATTEMPTS: 0 },
      { JOB_TYPE: "PHOTO_HASH_CHECK", STATE: "QUEUED", ATTEMPTS: 0 },
      { JOB_TYPE: "AI_CHECK", STATE: "QUEUED", ATTEMPTS: 0 },
      { JOB_TYPE: "FIND_RELATED", STATE: "QUEUED", ATTEMPTS: 0 },
      { JOB_TYPE: "COMPARE_TEXTS", STATE: "QUEUED", ATTEMPTS: 0 },
    ]);
    expect(await auditRows("ISSUE_REPORTED")).toEqual([
      {
        ACTOR_ID: reporterId,
        ACTOR_ROLE: "CITIZEN",
        ENTITY_ID: id,
        OLD_VALUE: null,
        NEW_VALUE: "REPORTED",
      },
    ]);
    expect(await auditRows("FLAG_RAISED")).toMatchObject([
      { ACTOR_ROLE: "SYSTEM", NEW_VALUE: "VALIDATION_PENDING" },
    ]);
  });

  test.each([
    ["is missing", {}],
    ["is empty", { device_lat: "", device_lng: "", captured_at: "" }],
  ])("accepts a report when the device location %s", async (_text, fields) => {
    const response = await report(reportFields(fields));

    expect(response.status).toBe(201);
    expect(await query("SELECT flag_type FROM issue_flags")).toEqual([
      { FLAG_TYPE: "VALIDATION_PENDING" },
    ]);
  });

  test("accepts a PNG", async () => {
    const png = await createPhoto().resize(200).png().toBuffer();

    const response = await report(reportFields(), png);

    expect(response.status).toBe(201);
    expect(await query("SELECT mime_type FROM issue_photos")).toEqual([
      { MIME_TYPE: "image/png" },
    ]);
  });

  test("refuses a place outside the city", async () => {
    const response = await report(reportFields({ lat: 18.5204, lng: 73.8567 }));

    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: "OUTSIDE_CITY",
      message: expect.stringMatching(/outside .* city limits/),
    });
    expect(await countRows()).toEqual(NOTHING);
  });

  test("accepts and flags a place just outside the outline", async () => {
    const nearEdge = { lat: 16.8975, lng: 74.6 };
    const metres = metresOutsideCity({
      latitude: nearEdge.lat,
      longitude: nearEdge.lng,
    });
    expect(metres).toBeGreaterThan(0);

    const strict = loadTestConfig();
    strict.reports.boundaryMarginM = metres - 1;
    app = createApp(strict);
    expect((await report(reportFields(nearEdge))).status).toBe(400);

    strict.reports.boundaryMarginM = metres + 1;
    app = createApp(strict);
    expect((await report(reportFields(nearEdge))).status).toBe(201);
    expect(
      await query("SELECT flag_type FROM issue_flags ORDER BY id"),
    ).toEqual([
      { FLAG_TYPE: "VALIDATION_PENDING" },
      { FLAG_TYPE: "OUTSIDE_BOUNDARY" },
    ]);
  });

  test("rounds places to what the database keeps", async () => {
    const response = await report(
      reportFields({ lat: 16.85241239, device_lat: 1e-130, device_lng: 0 }),
    );

    expect(response.status).toBe(201);
    expect(response.body.issue.latitude).toBe(16.852412);
    expect(await query("SELECT latitude, longitude FROM issue_photos")).toEqual(
      [{ LATITUDE: 0, LONGITUDE: 0 }],
    );
  });

  test("refuses a text file renamed to photo.jpg", async () => {
    const response = await report(reportFields(), Buffer.from("not a photo"));

    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: "PHOTO_INVALID",
      message: expect.stringMatching(/JPEG or PNG/),
    });
    expect(await countRows()).toEqual(NOTHING);
  });

  test("refuses a damaged photo", async () => {
    const cut = jpeg.subarray(0, jpeg.length / 2);
    const onlyStart = Buffer.concat([
      jpeg.subarray(0, 3),
      Buffer.from("x".repeat(500)),
    ]);

    for (const photo of [cut, onlyStart]) {
      const response = await report(reportFields(), photo);
      expect(response.status).toBe(400);
      expect(response.body.error).toMatchObject({
        code: "PHOTO_INVALID",
        message: expect.stringMatching(/damaged/),
      });
    }
    expect(await countRows()).toEqual(NOTHING);
  });

  test("refuses a photo over the size limit", async () => {
    const large = Buffer.concat([jpeg, Buffer.alloc(1024 * 1024)]);

    const response = await report(reportFields(), large);

    expect(response.status).toBe(413);
    expect(response.body.error).toMatchObject({
      code: "PHOTO_TOO_LARGE",
      message: expect.stringMatching(/too large.*1 MB/),
    });
    expect(await countRows()).toEqual(NOTHING);
  });

  test("refuses a report without a photo", async () => {
    const response = await report(reportFields(), null);

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(/Add a photo/);
  });

  test.each([
    ["an empty description", { description: "  " }, /Describe/],
    ["a long description", { description: "a".repeat(1001) }, /1000/],
    ["a missing latitude", { lat: "" }, /lat/],
    ["text as longitude", { lng: "east" }, /lng/],
    ["an impossible latitude", { lat: 91 }, /lat/],
    ["half a device location", { device_lat: 16.85 }, /together/],
    ["an unclear time", { captured_at: "yesterday" }, /captured_at/],
    ["an impossible year", { captured_at: "0000-01-01T00:00:00Z" }, /1970/],
    ["a time far ahead", { device_time: "9999-12-31T23:59:59Z" }, /2100/],
    ["a request id that is not a UUID", { client_request_id: "1" }, /UUID/],
    ["an unknown field", { status: "RESOLVED" }, /status/],
  ])("refuses %s", async (_description, change, message) => {
    const response = await report(reportFields(change as unknown as Fields));

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(message);
    expect(await countRows()).toEqual(NOTHING);
  });

  test("returns the first issue when a request is repeated", async () => {
    const fields = reportFields();

    const first = await report(fields);
    const second = await report(fields);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await countRows()).toMatchObject({ ISSUES: 1, PHOTOS: 1, JOBS: 5 });
  });

  test("creates one issue when a request arrives twice at once", async () => {
    const fields = reportFields();

    const responses = await Promise.all([report(fields), report(fields)]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 201,
    ]);
    expect(await countRows()).toMatchObject({ ISSUES: 1, PHOTOS: 1, JOBS: 5 });
  });

  test("two citizens may use the same request id", async () => {
    const other = await createAndLogin(app, neighbour);
    const fields = reportFields();

    await report(fields);
    const response = await report(fields, jpeg, other.accessToken);

    expect(response.status).toBe(201);
    expect(await countRows()).toMatchObject({ ISSUES: 2 });
  });

  test("leaves nothing behind when saving fails halfway", async () => {
    jest.spyOn(console, "error").mockImplementation();
    const fields = reportFields();
    const failing = jest
      .spyOn(issuePhotos, "insertPhoto")
      .mockImplementation(async (connection) => {
        const inserted = await connection.execute("SELECT id FROM issues");
        expect(inserted.rows).toHaveLength(1);
        throw new Error("connection lost");
      });

    const response = await report(fields);

    expect(failing).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(500);
    expect(await countRows()).toEqual(NOTHING);

    failing.mockRestore();
    expect((await report(fields)).status).toBe(201);
  });

  test("limits the reports per hour, but not retries", async () => {
    const { reportsPerHour } = loadTestConfig().reports;
    const first = reportFields();
    await report(first);
    for (let i = 1; i < reportsPerHour; i++) {
      await createIssue();
    }

    const refused = await report(reportFields());
    expect(refused.status).toBe(429);
    expect(refused.body.error).toMatchObject({
      code: "TOO_MANY_REPORTS",
      message: expect.stringMatching(/5 reports per hour/),
    });
    expect((await report(first)).status).toBe(200);

    const other = await createAndLogin(app, neighbour);
    await createIssue({}, other.accessToken);
  });

  test("the hourly limit holds for reports sent at once", async () => {
    const { reportsPerHour } = loadTestConfig().reports;

    const responses = await Promise.all(
      Array.from({ length: reportsPerHour + 3 }, () => report(reportFields())),
    );

    const saved = responses.filter((response) => response.status === 201);
    expect(saved).toHaveLength(reportsPerHour);
  });

  test("is for citizens only", async () => {
    const staff = await createAndLogin(app, officer);

    expect((await report(reportFields(), jpeg, staff.accessToken)).status).toBe(
      403,
    );
    expect((await request(app).post("/issues")).status).toBe(401);
  });
});

describe("GET /issues/nearby", () => {
  const nearby = (as?: string) =>
    get(`/issues/nearby?lat=${SANGLI.lat}&lng=${SANGLI.lng}`, as);

  const metresNorth = (metres: number) => ({
    lat: (SANGLI.lat + metres / METRES_PER_DEGREE).toFixed(6),
  });

  test("finds an issue 30 m away and not one 200 m away", async () => {
    const near = await createIssue(metresNorth(30));
    await createIssue(metresNorth(200));
    await updateIssue(near, "status = 'ACKNOWLEDGED'");
    const other = await createAndLogin(app, neighbour);

    const response = await nearby(other.accessToken);

    expect(response.status).toBe(200);
    expect(response.body.issues).toEqual([
      {
        id: near,
        distanceM: 30,
        latitude: Number(metresNorth(30).lat),
        longitude: SANGLI.lng,
        status: "ACKNOWLEDGED",
        isOwn: false,
        photoUrl: null,
        createdAt: expect.any(String),
      },
    ]);
  });

  test("shows a report that was not reviewed only to its reporter", async () => {
    const id = await createIssue();
    const other = await createAndLogin(app, neighbour);

    expect((await nearby(other.accessToken)).body.issues).toEqual([]);
    expect((await nearby()).body.issues).toMatchObject([
      {
        id,
        isOwn: true,
        status: "REPORTED",
        photoUrl: `/issues/${id}/thumbnail`,
      },
    ]);
  });

  test("leaves out the corners of the search box", async () => {
    await createIssue({
      lat: (SANGLI.lat + 45 / METRES_PER_DEGREE).toFixed(6),
      lng: (SANGLI.lng + 45 / METRES_PER_DEGREE).toFixed(6),
    });

    expect((await nearby()).body.issues).toEqual([]);
  });

  test("lists the closest first", async () => {
    const far = await createIssue(metresNorth(40));
    const near = await createIssue(metresNorth(10));

    const { issues } = (await nearby()).body;

    expect(issues.map((issue: { id: number }) => issue.id)).toEqual([
      near,
      far,
    ]);
  });

  test("shows only active issues", async () => {
    const acknowledged = await createIssue();
    const inProgress = await createIssue();
    const resolved = await createIssue();
    const rejected = await createIssue();
    await updateIssue(acknowledged, "status = 'ACKNOWLEDGED'");
    await updateIssue(inProgress, "status = 'IN_PROGRESS'");
    await updateIssue(resolved, "status = 'RESOLVED'");
    await rejectIssue(rejected, "Not a pothole");

    const { issues } = (await nearby()).body;

    expect(issues.map((issue: { id: number }) => issue.id).sort()).toEqual(
      [acknowledged, inProgress].sort(),
    );
  });

  test("needs a location", async () => {
    expect((await get("/issues/nearby")).status).toBe(400);
    expect((await get("/issues/nearby?lat=16.85&lng=x")).status).toBe(400);
  });
});

describe("POST /issues/:id/support", () => {
  async function createAccepted() {
    const id = await createIssue();
    await updateIssue(id, "status = 'ACKNOWLEDGED'");
    return id;
  }

  test("counts a citizen once", async () => {
    const id = await createAccepted();
    const other = await createAndLogin(app, neighbour);

    const first = await support(id, other.accessToken);
    const second = await support(id, other.accessToken);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ issueId: id, supportCount: 1 });
    expect(await auditRows("ISSUE_SUPPORTED")).toHaveLength(1);
  });

  test("counts a citizen once when both requests arrive together", async () => {
    const id = await createAccepted();
    const other = await createAndLogin(app, neighbour);

    const responses = await Promise.all([
      support(id, other.accessToken),
      support(id, other.accessToken),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      200, 201,
    ]);
    expect((await get(`/issues/${id}`)).body.issue.supportCount).toBe(1);
  });

  test("refuses the reporter", async () => {
    const id = await createIssue();

    expect((await support(id, token)).status).toBe(409);
    expect(await query("SELECT id FROM issue_supports")).toEqual([]);
  });

  test("refuses unreviewed and unknown issues", async () => {
    const rejected = await createIssue();
    await rejectIssue(rejected, "Not a pothole");
    const other = await createAndLogin(app, neighbour);

    const unreviewed = await createIssue();
    for (const id of [rejected, unreviewed, 999999999]) {
      expect((await support(id, other.accessToken)).status).toBe(404);
    }
  });
});

describe("POST /issues/:id/withdraw", () => {
  const withdraw = (id: number, body: object, as = token) =>
    request(app)
      .post(`/issues/${id}/withdraw`)
      .auth(as, { type: "bearer" })
      .send(body);
  const MISTAKE = { reason: "SENT_BY_MISTAKE" };
  const asOfficer = async (path: string, body = {}) => {
    const staff = await createAndLogin(app, officer);
    return {
      staff,
      sent: await request(app)
        .post(`/officer/issues/${path}`)
        .auth(staff.accessToken, { type: "bearer" })
        .send(body),
    };
  };

  test("closes the report with the reason, and keeps it on record", async () => {
    const id = await createIssue();

    const response = await withdraw(id, {
      reason: "WRONG_PLACE",
      details: "One street further",
    });

    expect(response.status).toBe(200);
    expect(response.body.issue).toMatchObject({
      status: "REPORTED",
      closure: {
        type: "WITHDRAWN",
        reason: "The place was wrong: One street further",
      },
    });
    expect((await withdraw(id, MISTAKE)).status).toBe(200);
    expect(await auditRows("ISSUE_CLOSED")).toEqual([
      {
        ACTOR_ID: reporterId,
        ACTOR_ROLE: "CITIZEN",
        ENTITY_ID: id,
        OLD_VALUE: "REPORTED",
        NEW_VALUE: "WITHDRAWN",
      },
    ]);
    expect(await countRows()).toMatchObject({ ISSUES: 1, PHOTOS: 1 });
    const { staff, sent } = await asOfficer(`${id}/accept`);
    expect(sent.status).toBe(409);
    const seenBy = (path: string) => get(path, staff.accessToken);
    expect((await seenBy("/officer/queue")).body.issues).toEqual([]);
    expect((await seenBy(`/officer/issues/${id}`)).body.issue.closure).toEqual(
      expect.objectContaining({ type: "WITHDRAWN" }),
    );
    expect((await get("/issues/mine")).body.issues).toHaveLength(1);
    const nearby = `/issues/nearby?lat=${SANGLI.lat}&lng=${SANGLI.lng}`;
    expect((await get(nearby)).body.issues).toEqual([]);
  });

  test("is refused after the review", async () => {
    const id = await createIssue();
    await asOfficer(`${id}/accept`);

    const response = await withdraw(id, MISTAKE);

    expect(response.status).toBe(409);
    expect(response.body.error).toMatchObject({
      code: "ISSUE_CHANGED",
      message: expect.stringMatching(/already reviewed/),
    });
    const rejected = await createIssue();
    await rejectIssue(rejected, "Not a pothole");
    expect((await withdraw(rejected, MISTAKE)).status).toBe(409);
  });

  test("of a review and a withdrawal at the same moment, one counts", async () => {
    const id = await createIssue();
    const staff = await createAndLogin(app, officer);

    const [withdrawn, accepted] = await Promise.all([
      withdraw(id, MISTAKE),
      request(app)
        .post(`/officer/issues/${id}/accept`)
        .auth(staff.accessToken, { type: "bearer" }),
    ]);

    expect([withdrawn.status, accepted.status].sort()).toEqual([200, 409]);
    const { status, closure } = (await get(`/issues/${id}`)).body.issue;
    expect([status, closure?.type]).toEqual(
      withdrawn.status === 200
        ? ["REPORTED", "WITHDRAWN"]
        : ["ACKNOWLEDGED", undefined],
    );
  });

  test("is refused when the report of someone else is joined with it", async () => {
    const id = await createIssue();
    const other = await createAndLogin(app, neighbour);
    const joined = (await report(reportFields(), jpeg, other.accessToken)).body
      .issue.id;
    const { sent } = await asOfficer(`${joined}/link-duplicate`, {
      mainIssueId: id,
      reason: "The same pothole",
    });
    expect(sent.status).toBe(200);

    const response = await withdraw(id, MISTAKE);

    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/joined with yours/);
  });

  test("is for the reporter, with a reason", async () => {
    const id = await createIssue();
    const other = await createAndLogin(app, neighbour);
    const staff = await createAndLogin(app, officer);

    expect((await withdraw(id, MISTAKE, other.accessToken)).status).toBe(404);
    expect((await withdraw(id, MISTAKE, staff.accessToken)).status).toBe(403);
    for (const body of [{}, { reason: "BORED" }, { reason: "OTHER" }]) {
      expect((await withdraw(id, body)).status).toBe(400);
    }
    expect((await get(`/issues/${id}`)).body.issue.closure).toBeNull();
  });

  test("still counts towards the reports per hour", async () => {
    const { reportsPerHour } = loadTestConfig().reports;
    for (let sent = 0; sent < reportsPerHour; sent++) {
      await withdraw(await createIssue(), MISTAKE);
    }
    expect((await report(reportFields())).status).toBe(429);
  });
});

describe("reading issues", () => {
  test("a citizen cannot read another citizen's issue", async () => {
    const id = await createIssue();
    const other = await createAndLogin(app, neighbour);

    const issue = await get(`/issues/${id}`, other.accessToken);
    const photo = await get(`/issues/${id}/photo`, other.accessToken);
    const mine = await get("/issues/mine", other.accessToken);

    expect(issue.status).toBe(404);
    expect(photo.status).toBe(404);
    expect(mine.body).toEqual({ issues: [] });
  });

  test("lists my own reports, newest first", async () => {
    const first = await createIssue();
    const second = await createIssue();

    const { issues } = (await get("/issues/mine")).body;

    expect(issues.map((issue: { id: number }) => issue.id)).toEqual([
      second,
      first,
    ]);
  });

  test("shows the reporter why an issue was rejected", async () => {
    const id = await createIssue();
    await rejectIssue(id, "This is a private road");

    const { issue } = (await get(`/issues/${id}`)).body;

    expect(issue.closure).toEqual({
      type: "REJECTED",
      reason: "This is a private road",
      closedAt: expect.any(String),
    });
    expect(issue.lastUpdateAt).toBe(issue.closure.closedAt);
    expect(issue).not.toHaveProperty("flags");
  });

  test("shows an officer the reporter, the photo details and the flags", async () => {
    const id = await createIssue();
    const staff = await createAndLogin(app, officer);

    const { issue } = (await get(`/issues/${id}`, staff.accessToken)).body;

    expect(issue).toMatchObject({
      reporter: {
        id: reporterId,
        fullName: "Asha Patil",
        phone: citizen.phone,
      },
      photo: { capturedAt: null, latitude: null },
      flags: [{ type: "VALIDATION_PENDING" }],
      timeline: [{ status: "REPORTED" }],
    });
  });

  test("a contractor is refused", async () => {
    const id = await createIssue();
    const contractor = await createAndLogin(app, {
      role: "CONTRACTOR",
      fullName: "Vijay Shinde",
      phone: "9876543221",
      password: PASSWORD,
      companyName: "Krishna Roadworks",
    });

    expect((await get(`/issues/${id}`, contractor.accessToken)).status).toBe(
      403,
    );
  });

  test("returns the photo exactly as it was sent", async () => {
    const id = await createIssue();
    const staff = await createAndLogin(app, officer);

    for (const as of [token, staff.accessToken]) {
      const response = await get(`/issues/${id}/photo`, as);
      expect(response.status).toBe(200);
      expect(response.headers["content-type"]).toBe("image/jpeg");
      expect(jpeg.equals(response.body)).toBe(true);
    }
  });

  test("the small photo is for the reporter, without its hidden location", async () => {
    const withLocation = await createPhoto()
      .withExif({ IFD3: { GPSLatitude: "16/1 51/1 0/1" } })
      .jpeg()
      .toBuffer();
    const { body } = await report(reportFields(), withLocation);
    const other = await createAndLogin(app, neighbour);
    const path = `/issues/${body.issue.id}/thumbnail`;

    const response = await get(path);

    expect(response.status).toBe(200);
    expect((await sharp(withLocation).metadata()).exif).toBeDefined();
    const thumbnail = await sharp(response.body).metadata();
    expect(thumbnail).toMatchObject({ format: "jpeg", width: 320 });
    expect(thumbnail.exif).toBeUndefined();

    for (const status of ["REPORTED", "ACKNOWLEDGED", "RESOLVED"]) {
      await updateIssue(body.issue.id, `status = '${status}'`);
      expect((await get(path, other.accessToken)).status).toBe(404);
    }
  });
});
