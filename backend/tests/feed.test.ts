import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import { insertPhoto } from "../src/db/issuePhotos";
import { insertSupport } from "../src/db/issueSupports";
import { insertIssue, insertStatusChange } from "../src/db/issues";
import { closePool, query, timeBind, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { findWard, loadWards, wardNumbers } from "../src/domain/wards";
import type { IssueStatus } from "../src/domain/issueStatus";
import { addWorkingDays, dayInCity } from "../src/domain/workingDays";
import { MAX_PINS } from "../src/feed/routes";
import { updateIssueWards } from "../src/issues/updateIssueWards";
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
import { findingOf } from "./visits";

jest.setTimeout(30_000);

const WARD_FILE = path.join(__dirname, "wards.geojson");
const HERE = { latitude: 16.8524, longitude: 74.5815 };
const AT_HERE = "lat=16.8524&lng=74.5815";
const METRES_PER_DEGREE = 111_195;
const AT_SITE = {
  device_lat: String(HERE.latitude),
  device_lng: String(HERE.longitude),
};
const CAPTURED = "2027-01-04T04:30:00.000Z";
const DAY_MS = 24 * 60 * 60 * 1000;
const north = (metres: number) => ({
  ...HERE,
  latitude: HERE.latitude + metres / METRES_PER_DEGREE,
});

type Account = { user: User; accessToken: string };
let app: Express;
let photo: Buffer;
let patil: Account;
let kale: Account;
let boss: Account;
let asha: Account;
let ravi: Account;
let sunil: Account;
let krishna: Account;

beforeAll(async () => {
  await openTestDatabase();
  photo = await sharp({
    create: { width: 1600, height: 1200, channels: 3, background: "gray" },
  })
    .withExif({ IFD3: { GPSLatitude: "16/1 51/1 0/1" } })
    .jpeg()
    .toBuffer();
});
afterAll(closePool);
afterEach(() => loadWards("no such file"));

beforeEach(async () => {
  await deleteTestData();
  app = createApp(loadTestConfig());
  patil = await createAndLogin(app, officer);
  kale = await createAndLogin(app, {
    ...officer,
    fullName: "Ravindra Kale",
    phone: "9876543240",
  });
  boss = await createAndLogin(app, admin);
  asha = await createAndLogin(app, citizen);
  ravi = await createAndLogin(app, {
    ...citizen,
    fullName: "Ravi Supporter",
    phone: "9876543250",
  });
  sunil = await createAndLogin(app, {
    ...citizen,
    fullName: "Sunil Stranger",
    phone: "9876543251",
  });
  const user = await createAccount(
    {
      role: "CONTRACTOR",
      fullName: "Nitin Jadhav",
      phone: "9876543230",
      password: PASSWORD,
      companyName: "Krishna Roadworks",
    },
    "SYSTEM",
  );
  krishna = { user, accessToken: (await login(app, user.phone)).accessToken };
});

const get = (url: string, { accessToken }: Account) =>
  request(app).get(url).auth(accessToken, { type: "bearer" });
const post = (url: string, { accessToken }: Account) =>
  request(app).post(url).auth(accessToken, { type: "bearer" });

const change = (sql: string, binds: Record<string, number> = {}) =>
  withTransaction((connection) => connection.execute(sql, binds));

interface NewReport {
  status?: IssueStatus;
  reporter?: Account;
  place?: { latitude: number; longitude: number };
  daysAgo?: number;
}

function addIssue({
  status = "ACKNOWLEDGED",
  reporter = asha,
  place = HERE,
  daysAgo = 0,
}: NewReport = {}): Promise<number> {
  return withTransaction(async (connection) => {
    const issueId = await insertIssue(connection, {
      reporterId: reporter.user.id,
      status,
      description: "Opposite the house of Asha Kulkarni, 9876543210",
      ...place,
      wardNumber: findWard(place),
    });
    await insertStatusChange(connection, {
      issueId,
      to: status,
      actor: patil.user,
    });
    await insertPhoto(connection, {
      issueId,
      kind: "REPORT",
      uploadedBy: reporter.user.id,
      content: photo,
      thumbnail: photo,
      mimeType: "image/jpeg",
      sha256: "x",
      receivedAt: new Date(),
    });
    await connection.execute(
      `UPDATE issues SET created_at = :time,
              resolved_at = CASE WHEN status = 'RESOLVED' THEN :time END
       WHERE id = :id`,
      {
        id: issueId,
        time: timeBind(new Date(Date.now() - daysAgo * DAY_MS)),
      },
    );
    return issueId;
  });
}

const addSupport = (issueId: number, { user }: Account) =>
  withTransaction((connection) => insertSupport(connection, issueId, user.id));

const close = (id: number, type: "REJECTED" | "DUPLICATE") =>
  change(
    `UPDATE issues SET closure_type = '${type}', closure_reason = 'Test',
            closed_at = SYSTIMESTAMP, closed_by = :officer_id
     WHERE id = :id`,
    { id, officer_id: patil.user.id },
  );

async function feed(tab: string, who = sunil, more = AT_HERE) {
  const response = await get(`/feed?tab=${tab}&${more}`, who).expect(200);
  return response.body;
}
const idsOf = ({ issues }: { issues: { id: number }[] }) =>
  issues.map(({ id }) => id);

const BOX = "minLat=16.8&maxLat=16.9&minLng=74.5&maxLng=74.7";
async function pins(show: string, who = sunil, box = BOX) {
  const response = await get(`/feed/map?show=${show}&${box}`, who).expect(200);
  return response.body as {
    pins: { id: number; isBeingChecked: boolean }[];
    hasMore: boolean;
  };
}

const card = async (id: number, who = sunil) =>
  (await get(`/feed/issues/${id}`, who).expect(200)).body.issue;

const mark = (id: number, photoId: number, who = patil) =>
  post(`/officer/issues/${id}/photos/${photoId}/publish`, who);
const unmark = (id: number, photoId: number, who = patil) =>
  post(`/officer/issues/${id}/photos/${photoId}/unpublish`, who);

const photoIds = async (id: number, kind: string) =>
  (
    await query<{ ID: number }>(
      `SELECT id FROM issue_photos WHERE issue_id = :id AND kind = :kind
       ORDER BY id`,
      { id, kind },
    )
  ).map(({ ID }) => ID);

async function assign(id: number) {
  await change("UPDATE issues SET priority = 'NORMAL' WHERE id = :id", { id });
  await post(`/officer/issues/${id}/assign`, patil)
    .send({
      contractorId: krishna.user.contractorId,
      deadline: addWorkingDays(dayInCity(new Date()), 7, "NORMAL", {
        weeklyDaysOff: ["SUNDAY"],
        periods: [],
      })!.day,
    })
    .expect(201);
}

async function submitRepair(id: number): Promise<number> {
  const sent = await post(`/contractor/jobs/${id}/submissions`, krishna)
    .field({
      client_request_id: randomUUID(),
      captured_at: [CAPTURED, CAPTURED],
    })
    .attach("photos", photo, "a.jpg")
    .attach("photos", photo, "b.jpg")
    .expect(201);
  return sent.body.job.submissions.at(-1).id;
}

async function visit(
  submissionId: number,
  finding?: string,
  who = patil,
): Promise<number> {
  await post(`/officer/submissions/${submissionId}/photos`, who)
    .field({
      client_request_id: randomUUID(),
      captured_at: CAPTURED,
      ...AT_SITE,
    })
    .attach("photo", photo, "photo.jpg")
    .expect(201);
  const [{ ID }] = await query<{ ID: number }>(
    "SELECT MAX(id) AS id FROM site_inspections",
  );
  if (finding) {
    const { path, ids } = await findingOf(ID);
    await post(path, who)
      .send({ ...ids, finding })
      .expect(200);
  }
  return ID;
}

async function addRepaired(): Promise<number> {
  const id = await addIssue();
  await addSupport(id, ravi);
  await assign(id);
  await post(`/contractor/jobs/${id}/start`, krishna).expect(200);
  const visitId = await visit(await submitRepair(id), "REPAIRED");
  await post(`/admin/repairs/${id}/approve`, boss)
    .send({ visitId })
    .expect(200);
  return id;
}

const dispute = (id: number, who = ravi) =>
  post(`/issues/${id}/feedback`, who)
    .field({
      answer: "NOT_FIXED",
      reason: "STILL_THERE",
      client_request_id: randomUUID(),
      captured_at: CAPTURED,
    })
    .attach("photo", photo, "photo.jpg")
    .expect(201);

describe("who sees what", () => {
  test("rejected and duplicate reports are in no list, on no map and have no card", async () => {
    for (const status of ["ACKNOWLEDGED", "RESOLVED"] as const) {
      for (const type of ["REJECTED", "DUPLICATE"] as const) {
        const id = await addIssue({ status });
        await close(id, type);
        await get(`/feed/issues/${id}`, sunil).expect(404);
        await get(`/feed/issues/${id}`, asha).expect(404);
      }
    }

    for (const tab of ["near", "fixed"]) {
      expect(await feed(tab)).toMatchObject({ issues: [], total: 0 });
    }
    expect((await feed("near", sunil, "")).issues).toEqual([]);
    for (const show of ["active", "fixed", "mine"]) {
      expect((await pins(show, asha)).pins).toEqual([]);
    }
  });

  test("a REPORTED issue is visible only to its reporter", async () => {
    const id = await addIssue({ status: "REPORTED" });

    for (const who of [sunil, asha]) {
      expect((await feed("near", who)).issues).toEqual([]);
      expect((await pins("active", who)).pins).toEqual([]);
    }
    await get(`/feed/issues/${id}`, sunil).expect(404);
    expect((await pins("mine", sunil)).pins).toEqual([]);
    expect((await pins("mine", asha)).pins).toMatchObject([{ id }]);
    expect(await card(id, asha)).toMatchObject({
      isOwn: true,
      update: { type: "REPORTED" },
    });
    const near = await get(`/issues/nearby?${AT_HERE}`, sunil).expect(200);
    expect(near.body.issues).toEqual([]);
    for (const url of ["", "/photo", "/thumbnail", "/feedback"]) {
      await get(`/issues/${id}${url}`, sunil).expect(404);
    }
    await post(`/issues/${id}/support`, sunil).expect(404);
  });

  test("no endpoint tells another citizen who reported, checked or repaired it", async () => {
    const id = await addRepaired();
    const open = await addIssue();
    for (const photoId of await photoIds(id, "REPORT")) {
      await mark(id, photoId).expect(200);
    }

    const urls = [
      `/feed?tab=near&${AT_HERE}`,
      `/feed?tab=fixed&${AT_HERE}`,
      "/feed?tab=ward",
      `/feed/map?${BOX}`,
      `/feed/map?show=fixed&${BOX}`,
      `/feed/issues/${id}`,
      `/feed/issues/${open}`,
      `/issues/nearby?${AT_HERE}`,
      `/issues/${id}/feedback`,
      "/issues/mine",
      "/me/notifications",
      "/me/ward",
    ];
    for (const url of urls) {
      const { status, text } = await get(url, ravi);
      expect([url, status]).toEqual([url, 200]);
      expect(text).not.toMatch(
        /Asha|Kulkarni|Opposite|98765|Patil|Nitin|Meera|Joshi|Krishna|reporter/i,
      );
    }
    for (const url of ["", "/photo", "/thumbnail"]) {
      await get(`/issues/${id}${url}`, ravi).expect(404);
    }
  });

  test("the feed is for citizens only", async () => {
    for (const who of [patil, boss, krishna]) {
      for (const url of ["/feed?tab=near", `/feed/map?${BOX}`, "/me/ward"]) {
        await get(url, who).expect(403);
      }
    }
    await request(app).get("/feed?tab=near").expect(401);
  });
});

describe("the lists", () => {
  test("near me goes by distance and then the newest, never by support", async () => {
    const far = await addIssue({ place: north(450) });
    const olderNear = await addIssue({ place: north(20), daysAgo: 5 });
    const newerNear = await addIssue({ place: north(80), daysAgo: 1 });
    await addSupport(far, ravi);
    await addSupport(far, sunil);
    await addSupport(olderNear, ravi);

    const body = await feed("near");

    expect(idsOf(body)).toEqual([newerNear, olderNear, far]);
    expect(body.issues[2].distanceM).toBe(450);
    const second = await feed("near", sunil, `${AT_HERE}&page=2&pageSize=2`);
    expect(idsOf(second)).toEqual([far]);
    expect(second.total).toBe(3);
  });

  test("without a location the newest come first and have no distance", async () => {
    const older = await addIssue({ daysAgo: 3 });
    const newer = await addIssue({ place: north(900) });

    const body = await feed("near", sunil, "");

    expect(idsOf(body)).toEqual([newer, older]);
    expect(body.issues[0].distanceM).toBeNull();
  });

  test("fixed recently ends after the days in the settings", async () => {
    const fresh = await addIssue({ status: "RESOLVED", daysAgo: 29 });
    await addIssue({ status: "RESOLVED", daysAgo: 31 });
    const open = await addIssue();

    expect(idsOf(await feed("fixed"))).toEqual([fresh]);
    expect(idsOf(await feed("near"))).toEqual([open]);
  });

  test.each([
    "",
    "tab=mine",
    "tab=near&lat=16.85",
    "tab=near&lat=x&lng=1",
    "tab=near&pageSize=51",
  ])("refuses the query %p", async (text) => {
    await get(`/feed?${text}`, sunil).expect(400);
  });

  test("a card says what SMKC did last, without names", async () => {
    const id = await addIssue();
    const update = async () => (await card(id)).update.type;
    expect(await update()).toBe("ACCEPTED");
    await assign(id);
    expect(await update()).toBe("PLANNED");
    await post(`/contractor/jobs/${id}/start`, krishna).expect(200);
    expect(await update()).toBe("REPAIR_STARTED");
    const submissionId = await submitRepair(id);
    expect(await update()).toBe("REPAIR_SENT");
    const visitId = await visit(submissionId, "REPAIRED");
    await post(`/admin/repairs/${id}/approve`, boss)
      .send({ visitId })
      .expect(200);
    expect(await update()).toBe("RESOLVED");
  });

  test("the reporter and the supporters can say if it is fixed", async () => {
    const id = await addRepaired();
    for (const [who, canAnswer] of [
      [asha, true],
      [ravi, true],
      [sunil, false],
    ] as const) {
      expect((await card(id, who)).canAnswer).toBe(canAnswer);
    }
    await change(
      "UPDATE issues SET feedback_until = SYSTIMESTAMP - 1 WHERE id = :id",
      { id },
    );
    expect((await card(id, asha)).canAnswer).toBe(false);
  });
});

describe("people affected", () => {
  test("counts each person once, with the linked duplicates", async () => {
    const main = await addIssue({ reporter: asha });
    const duplicate = await addIssue({ reporter: sunil });
    const second = await addIssue({ reporter: asha });
    await addSupport(main, ravi);
    await addSupport(duplicate, ravi);
    await addSupport(duplicate, asha);
    expect((await card(main)).peopleAffected).toBe(2);

    for (const id of [duplicate, second]) {
      await post(`/officer/issues/${id}/link-duplicate`, patil)
        .send({ mainIssueId: main, reason: "Same pothole" })
        .expect(200);
    }

    // Asha, Ravi and Sunil.
    expect((await card(main)).peopleAffected).toBe(3);
  });
});

describe("a disputed repair", () => {
  test("is being checked again until an Admin decides", async () => {
    const id = await addRepaired();
    expect(idsOf(await feed("fixed"))).toEqual([id]);
    await dispute(id);

    expect(idsOf(await feed("fixed"))).toEqual([]);
    expect((await pins("fixed")).pins).toEqual([]);
    expect((await feed("near")).issues).toMatchObject([
      {
        id,
        status: "RESOLVED",
        isBeingChecked: true,
        update: { type: "CHECKED_AGAIN" },
      },
    ]);
    expect((await pins("active")).pins).toMatchObject([
      { id, isBeingChecked: true },
    ]);
    const mine = await get("/issues/mine", asha);
    expect(mine.body.issues).toMatchObject([{ id, isBeingChecked: true }]);

    const { latest } = (await get(`/admin/disputes/${id}`, boss)).body.issue
      .dispute;
    await post(`/admin/disputes/${id}/dismiss`, boss)
      .send({ ...latest, reason: "It is filled and level" })
      .expect(200);

    expect((await feed("fixed")).issues).toMatchObject([
      { id, isBeingChecked: false, update: { type: "RESOLVED" } },
    ]);
    expect(idsOf(await feed("near"))).toEqual([]);
  });
});

describe("photos that are safe to publish", () => {
  const publicUrl = (id: number, photoId: number) =>
    `/feed/issues/${id}/photos/${photoId}`;

  test("a report photo is private until it is marked, and again after an undo", async () => {
    const id = await addIssue();
    const [photoId] = await photoIds(id, "REPORT");
    const url = publicUrl(id, photoId);
    expect((await card(id)).photos).toEqual({ before: null, after: null });
    await get(url, sunil).expect(404);

    await mark(id, photoId, kale).expect(200);
    await mark(id, photoId).expect(200);

    expect((await card(id)).photos.before).toBe(url);
    const shown = await get(url, sunil).expect(200);
    expect(shown.headers["cache-control"]).toBe("no-store");
    const copy = await sharp(shown.body).metadata();
    expect(copy).toMatchObject({ format: "jpeg", width: 1080 });
    expect(copy.exif).toBeUndefined();
    const near = await get(`/issues/nearby?${AT_HERE}`, sunil);
    expect(near.body.issues[0].photoUrl).toBe(url);

    await unmark(id, photoId).expect(400);
    await unmark(id, photoId).send({ reason: "A face is visible" }).expect(200);

    await get(url, sunil).expect(404);
    expect((await card(id)).photos.before).toBeNull();
    expect(
      await query("SELECT id FROM issue_photos WHERE public_copy IS NOT NULL"),
    ).toEqual([]);
    expect(
      await query(
        `SELECT actor_id, action, reason, entity_id FROM audit_log
         WHERE action LIKE 'PHOTO_%' ORDER BY id`,
      ),
    ).toEqual([
      {
        ACTOR_ID: kale.user.id,
        ACTION: "PHOTO_PUBLISHED",
        REASON: null,
        ENTITY_ID: photoId,
      },
      {
        ACTOR_ID: patil.user.id,
        ACTION: "PHOTO_UNPUBLISHED",
        REASON: "A face is visible",
        ENTITY_ID: photoId,
      },
    ]);
  });

  test("a marked photo is not served while the report is not public", async () => {
    const id = await addIssue({ status: "REPORTED" });
    const [photoId] = await photoIds(id, "REPORT");
    await mark(id, photoId).expect(200);
    await get(publicUrl(id, photoId), sunil).expect(404);
    expect((await card(id, asha)).photos.before).toBeNull();

    await post(`/officer/issues/${id}/accept`, patil).expect(200);
    await get(publicUrl(id, photoId), sunil).expect(200);

    await close(id, "REJECTED");
    await get(publicUrl(id, photoId), sunil).expect(404);
    await unmark(id, photoId).send({ reason: "Closed" }).expect(200);
    await mark(id, photoId).expect(409);
  });

  test("an approved repair photo that is not marked never appears", async () => {
    const id = await addRepaired();
    const repair = await photoIds(id, "REPAIR");
    const site = await photoIds(id, "INSPECTION");

    expect((await card(id)).photos.after).toBeNull();
    for (const photoId of [...repair, ...site]) {
      await get(publicUrl(id, photoId), sunil).expect(404);
      await get(publicUrl(id, photoId), asha).expect(404);
    }
    await get(`/issues/${id}/feedback/photos/after`, ravi).expect(404);

    // Each photo on its own, by an Officer who was not there.
    await mark(id, repair[1], kale).expect(200);
    expect((await card(id)).photos.after).toBe(publicUrl(id, repair[1]));
    await get(publicUrl(id, repair[1]), sunil).expect(200);
    await get(publicUrl(id, repair[0]), sunil).expect(404);
  });

  test("an Officer marks a waiting repair only after the own site photo", async () => {
    const id = await addIssue();
    await assign(id);
    await post(`/contractor/jobs/${id}/start`, krishna).expect(200);
    const submissionId = await submitRepair(id);
    const [repair] = await photoIds(id, "REPAIR");
    await mark(id, repair).expect(403);

    const visitId = await visit(submissionId, "REPAIRED");
    const [site] = await photoIds(id, "INSPECTION");
    await mark(id, repair, kale).expect(403);
    await mark(id, site, kale).expect(403);
    await mark(id, repair).expect(200);
    await mark(id, site).expect(200);
    await get(publicUrl(id, repair), sunil).expect(404);
    expect((await card(id)).photos.after).toBeNull();

    await post(`/admin/repairs/${id}/approve`, boss)
      .send({ visitId })
      .expect(200);
    await get(publicUrl(id, repair), sunil).expect(200);
    await get(publicUrl(id, site), sunil).expect(200);
  });

  test("photos of a rejected repair stay private, also if they were marked", async () => {
    const id = await addIssue();
    await assign(id);
    await post(`/contractor/jobs/${id}/start`, krishna).expect(200);
    const visitId = await visit(await submitRepair(id), "REPAIRED");
    const [marked, unmarked] = await photoIds(id, "REPAIR");
    await mark(id, marked).expect(200);
    await post(`/admin/repairs/${id}/reject`, boss)
      .send({ visitId, reason: "The edge is open" })
      .expect(200);
    await mark(id, unmarked).expect(409);

    const secondVisit = await visit(await submitRepair(id), "REPAIRED");
    await post(`/admin/repairs/${id}/approve`, boss)
      .send({ visitId: secondVisit })
      .expect(200);

    await get(publicUrl(id, marked), sunil).expect(404);
    expect((await card(id)).photos.after).toBeNull();
    const { issue } = (await get(`/officer/issues/${id}/repairs`, patil)).body;
    expect(issue.submissions[0].photos[0].isPublic).toBeNull();
    expect(issue.submissions[1].photos[0].isPublic).toBe(false);
  });

  test("the photos of citizens with a dispute can never be marked", async () => {
    const id = await addRepaired();
    await dispute(id);
    const [photoId] = await photoIds(id, "FEEDBACK");

    await mark(id, photoId).expect(404);
    await change(
      "UPDATE issue_photos SET is_public = 1, public_copy = content",
    );
    await get(publicUrl(id, photoId), sunil).expect(404);
    await get(`/issues/${id}/feedback/photos/after`, asha).expect(200);
  });

  test("approved repairs without a public photo are listed for the Officers", async () => {
    const id = await addRepaired();
    const list = async () =>
      (await get("/officer/repairs-to-publish", kale).expect(200)).body;
    expect(await list()).toMatchObject({ issues: [{ id }], total: 1 });

    const [photoId] = await photoIds(id, "REPAIR");
    await mark(id, photoId, kale).expect(200);
    expect(await list()).toMatchObject({ issues: [], total: 0 });
  });

  test("Officers get a list of exactly the photos that citizens can see", async () => {
    const list = async () =>
      (await get("/officer/public-photos", kale).expect(200)).body;
    const waiting = await addIssue({ status: "REPORTED" });
    await mark(waiting, (await photoIds(waiting, "REPORT"))[0]).expect(200);
    const rejected = await addIssue();
    await mark(rejected, (await photoIds(rejected, "REPORT"))[0]).expect(200);
    await close(rejected, "REJECTED");
    const id = await addRepaired();
    const [report] = await photoIds(id, "REPORT");
    const [repair] = await photoIds(id, "REPAIR");
    expect(await list()).toMatchObject({ photos: [], total: 0 });

    await mark(id, report).expect(200);
    await mark(id, repair).expect(200);

    const body = await list();
    expect(body).toMatchObject({
      photos: [
        { id: repair, issueId: id, kind: "REPAIR" },
        { id: report, issueId: id, kind: "REPORT" },
      ],
      total: 2,
    });
    for (const { thumbnailUrl } of body.photos) {
      await get(thumbnailUrl, kale).expect(200);
    }
    await unmark(id, repair).send({ reason: "A face is visible" }).expect(200);
    expect(await list()).toMatchObject({ photos: [{ id: report }], total: 1 });
  });

  test("only an Officer can mark a photo", async () => {
    const id = await addIssue();
    const [photoId] = await photoIds(id, "REPORT");
    for (const who of [asha, krishna, boss]) {
      await mark(id, photoId, who).expect(403);
      await unmark(id, photoId, who).send({ reason: "x" }).expect(403);
      await get("/officer/repairs-to-publish", who).expect(403);
      await get("/officer/public-photos", who).expect(403);
    }
    const other = await addIssue();
    await mark(other, photoId).expect(404);
  });
});

describe("wards", () => {
  const WARD_7 = { latitude: 16.845, longitude: 74.595 };

  test("are found from the outlines, without the holes", () => {
    loadWards(WARD_FILE);
    expect(wardNumbers()).toEqual([7, 12]);
    expect(findWard(HERE)).toBe(12);
    expect(findWard(WARD_7)).toBe(7);
    expect(findWard({ latitude: 16.852, longitude: 74.602 })).toBeNull();
    expect(findWard({ latitude: 17, longitude: 74.58 })).toBeNull();
  });

  test("a file with another shape is refused", () => {
    expect(() => loadWards(path.join(__dirname, "../package.json"))).toThrow(
      "The ward file is not valid",
    );
  });

  test("without a file there are none", async () => {
    await addIssue();
    expect(await feed("ward")).toMatchObject({
      issues: [],
      ward: { wards: [], wardNumber: null },
    });
    await request(app)
      .put("/me/ward")
      .auth(sunil.accessToken, { type: "bearer" })
      .send({ wardNumber: 12 })
      .expect(400);
  });

  test("issues from before the file get their ward too", async () => {
    const id = await addIssue();
    const inSeven = await addIssue({ place: WARD_7 });
    expect((await card(id)).wardNumber).toBeNull();

    loadWards(WARD_FILE);
    expect(await updateIssueWards()).toBe(2);
    expect(await updateIssueWards()).toBe(0);

    expect((await card(id)).wardNumber).toBe(12);
    expect((await card(inSeven)).wardNumber).toBe(7);
  });

  test("the card has the ward of the place, not the one of the reporter", async () => {
    loadWards(WARD_FILE);
    const choose = (who: Account, wardNumber: number) =>
      request(app)
        .put("/me/ward")
        .auth(who.accessToken, { type: "bearer" })
        .send({ wardNumber });
    await choose(asha, 7).expect(200);
    await choose(sunil, 12).expect(200);
    await choose(sunil, 5).expect(400);
    const id = await addIssue({ reporter: asha });
    await addIssue({ place: WARD_7 });

    const body = await feed("ward");

    expect(body).toMatchObject({
      issues: [{ id, wardNumber: 12 }],
      total: 1,
      ward: { wards: [7, 12], wardNumber: 12 },
    });
  });

  test("a new report gets its ward", async () => {
    loadWards(WARD_FILE);
    await post("/issues", sunil)
      .field({
        client_request_id: randomUUID(),
        description: "Pothole",
        lat: "16.8524",
        lng: "74.5815",
      })
      .attach("photo", photo, "photo.jpg")
      .expect(201);
    expect(await query("SELECT ward_number FROM issues")).toEqual([
      { WARD_NUMBER: 12 },
    ]);
  });
});

describe("the map", () => {
  test("has only the pins in the visible area", async () => {
    const inside = await addIssue();
    await addIssue({ place: north(1000) });
    const box = "minLat=16.85&maxLat=16.855&minLng=74.58&maxLng=74.583";

    const body = await pins("active", sunil, box);

    expect(body).toEqual({
      pins: [
        {
          id: inside,
          ...HERE,
          status: "ACKNOWLEDGED",
          isBeingChecked: false,
        },
      ],
      hasMore: false,
    });
  });

  test("says when there are more pins than it sends", async () => {
    await withTransaction(async (connection) => {
      for (let i = 0; i < MAX_PINS; i++) {
        await insertIssue(connection, {
          reporterId: asha.user.id,
          status: "ACKNOWLEDGED",
          description: "Pothole",
          ...HERE,
        });
      }
    });
    expect((await pins("active")).hasMore).toBe(false);
    await addIssue();

    const body = await pins("active");

    expect(body.hasMore).toBe(true);
    expect(body.pins).toHaveLength(MAX_PINS);
  });

  test("needs the whole area", async () => {
    await get("/feed/map?minLat=16.8&maxLat=16.9", sunil).expect(400);
    await get(`/feed/map?show=all&${BOX}`, sunil).expect(400);
  });
});
