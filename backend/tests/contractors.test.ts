import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app";
import { closePool, query } from "../src/db/pool";
import { admin, createAndLogin, login, officer, PASSWORD } from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";

const krishna = {
  companyName: "Krishna Roadworks",
  fullName: "Nitin Jadhav",
  phone: "9876543230",
  password: PASSWORD,
};
const holi = {
  name: "Holi",
  type: "HOLIDAY",
  firstDay: "2027-03-22",
  lastDay: "2027-03-22",
};

// Every test creates accounts, and hashing their passwords takes time.
jest.setTimeout(30_000);

let app: Express;
let token: string;

beforeAll(openTestDatabase);
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(loadTestConfig());
  token = (await createAndLogin(app, admin)).accessToken;
});

function send(
  method: "get" | "post" | "patch" | "put" | "delete",
  path: string,
  body?: object,
  as = token,
) {
  const call = request(app)[method](`/admin${path}`);
  return call.auth(as, { type: "bearer" }).send(body);
}

function audit(prefix: string) {
  return query(
    `SELECT action, entity_id, old_value, new_value FROM audit_log
     WHERE action LIKE :prefix ORDER BY id`,
    { prefix: `${prefix}%` },
  );
}

test("only an Admin manages contractors and the calendar", async () => {
  await send("post", "/contractors", krishna);
  const staff = await createAndLogin(app, officer);
  const contractor = await login(app, krishna.phone);

  for (const as of [staff.accessToken, contractor.accessToken]) {
    for (const path of ["/contractors", "/calendar"]) {
      expect((await send("get", path, undefined, as)).status).toBe(403);
      expect((await send("post", path, {}, as)).status).toBe(403);
    }
    expect((await send("patch", "/contractors/1", {}, as)).status).toBe(403);
    expect((await send("put", "/calendar/1", {}, as)).status).toBe(403);
    expect((await send("delete", "/calendar/1", {}, as)).status).toBe(403);
  }
});

describe("contractors", () => {
  test("a company is created together with its account", async () => {
    const { status, body } = await send("post", "/contractors", {
      ...krishna,
      contactPhone: "9876543231",
    });

    expect(status).toBe(201);
    expect(body.contractor).toEqual({
      id: expect.any(Number),
      companyName: "Krishna Roadworks",
      contactPhone: "9876543231",
      isActive: true,
      openJobs: 0,
      account: {
        id: expect.any(Number),
        fullName: "Nitin Jadhav",
        phone: krishna.phone,
      },
    });
    expect((await send("get", "/contractors")).body.contractors).toEqual([
      body.contractor,
    ]);
    await login(app, krishna.phone);
  });

  test("nothing is kept when the number is taken or a field is wrong", async () => {
    const taken = { ...krishna, phone: admin.phone };
    expect((await send("post", "/contractors", taken)).status).toBe(409);
    for (const change of [
      { companyName: "" },
      { contactPhone: "123" },
      { password: "short" },
      { role: "ADMIN" },
    ]) {
      const body = { ...krishna, ...change };
      expect((await send("post", "/contractors", body)).status).toBe(400);
    }
    expect(await query("SELECT id FROM contractors")).toEqual([]);
  });

  test("changes are saved and audited", async () => {
    const { id } = (await send("post", "/contractors", krishna)).body
      .contractor;

    const { body } = await send("patch", `/contractors/${id}`, {
      companyName: "Krishna Infra",
      contactPhone: "9876543231",
    });

    expect(body.contractor).toMatchObject({
      companyName: "Krishna Infra",
      contactPhone: "9876543231",
    });
    expect(await audit("CONTRACTOR")).toEqual([
      {
        ACTION: "CONTRACTOR_RENAMED",
        ENTITY_ID: id,
        OLD_VALUE: "Krishna Roadworks",
        NEW_VALUE: "Krishna Infra",
      },
      {
        ACTION: "CONTRACTOR_PHONE_CHANGED",
        ENTITY_ID: id,
        OLD_VALUE: null,
        NEW_VALUE: null,
      },
    ]);
    expect((await send("patch", `/contractors/${id}`, {})).status).toBe(400);
    expect(
      (await send("patch", "/contractors/999999", { isActive: true })).status,
    ).toBe(404);
  });

  test("deactivating blocks the login until the company is active again", async () => {
    const { contractor } = (await send("post", "/contractors", krishna)).body;
    const { accessToken } = await login(app, krishna.phone);
    const jobs = () =>
      request(app)
        .get("/contractor/jobs")
        .auth(accessToken, { type: "bearer" });
    expect((await jobs()).status).toBe(200);

    const path = `/contractors/${contractor.id}`;
    await send("patch", path, { isActive: false });
    expect((await jobs()).status).toBe(403);
    await send("patch", path, { isActive: true });
    expect((await jobs()).status).toBe(401);
    await login(app, krishna.phone);

    expect(await audit("CONTRACTOR")).toMatchObject([
      { ACTION: "CONTRACTOR_DISABLED" },
      { ACTION: "CONTRACTOR_ENABLED" },
    ]);
    const other = await send("patch", `/users/${contractor.account.id}`, {
      isActive: false,
    });
    expect(other.status).toBe(409);
  });
});

describe("calendar", () => {
  test("periods can be added, changed and deleted, with an audit entry", async () => {
    const added = await send("post", "/calendar", holi);
    expect(added.status).toBe(201);
    const { period } = added.body;
    expect(period).toEqual({ id: period.id, ...holi, appliesToHigh: false });

    const monsoon = {
      name: "Monsoon",
      type: "RESTRICTED",
      firstDay: "2027-06-01",
      lastDay: "2027-09-30",
      appliesToHigh: true,
    };
    const path = `/calendar/${period.id}`;
    expect((await send("put", path, monsoon)).status).toBe(200);
    expect((await send("get", "/calendar")).body.periods).toEqual([
      { id: period.id, ...monsoon },
    ]);
    expect((await send("delete", path)).status).toBe(204);
    expect((await send("get", "/calendar")).body.periods).toEqual([]);

    const before = "HOLIDAY, 2027-03-22 to 2027-03-22: Holi";
    const after = "RESTRICTED, also HIGH, 2027-06-01 to 2027-09-30: Monsoon";
    expect(await audit("CALENDAR")).toMatchObject([
      { ACTION: "CALENDAR_ADDED", OLD_VALUE: null, NEW_VALUE: before },
      { ACTION: "CALENDAR_CHANGED", OLD_VALUE: before, NEW_VALUE: after },
      { ACTION: "CALENDAR_DELETED", OLD_VALUE: after, NEW_VALUE: null },
    ]);
    expect((await send("delete", path)).status).toBe(404);
    expect((await send("put", path, monsoon)).status).toBe(404);
  });

  test.each([
    { firstDay: "2027-02-30" },
    { firstDay: "22-03-2027" },
    { lastDay: "2027-03-21" },
    { type: "WEEKEND" },
    { name: " " },
    { appliesToHigh: true },
  ])("refuses %j", async (change) => {
    const response = await send("post", "/calendar", { ...holi, ...change });

    expect(response.status).toBe(400);
  });
});
