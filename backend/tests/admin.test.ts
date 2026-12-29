import type { Express } from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import { closePool, query } from "../src/db/pool";
import { seed, seedAccounts } from "../src/seed";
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

const newOfficer = {
  role: "OFFICER",
  fullName: officer.fullName,
  phone: officer.phone,
  password: PASSWORD,
};
const newContractor = {
  ...newOfficer,
  role: "CONTRACTOR",
  companyName: "Krishna Roadworks",
};

let app: Express;

beforeAll(openTestDatabase);
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(loadTestConfig());
});

function postUser(token: string, body: object) {
  return request(app).post("/admin/users").auth(token, bearer).send(body);
}

function patchUser(token: string, id: number | string, body: object) {
  return request(app)
    .patch(`/admin/users/${id}`)
    .auth(token, bearer)
    .send(body);
}

const bearer = { type: "bearer" } as const;

describe("access to /admin", () => {
  const { jwtSecret } = loadTestConfig().auth;

  test.each([citizen, officer, { ...newContractor, phone: "9876543219" }])(
    "gives a $role 403",
    async (details) => {
      const { accessToken } = await createAndLogin(
        app,
        details as typeof citizen,
      );

      const response = await postUser(accessToken, {
        ...newOfficer,
        phone: "9876543218",
      });

      expect(response.status).toBe(403);
      expect(await query("SELECT id FROM users")).toHaveLength(1);
    },
  );

  test("needs a token", async () => {
    const response = await request(app).post("/admin/users").send(newOfficer);

    expect(response.status).toBe(401);
  });

  test("refuses an expired token", async () => {
    const user = await createAccount(admin, "SYSTEM");
    const expired = jwt.sign({}, jwtSecret, {
      subject: String(user.id),
      expiresIn: -1,
    });

    const response = await postUser(expired, newOfficer);

    expect(response.status).toBe(401);
    expect(response.body.error.message).toBe("Token expired");
  });

  test("refuses forged tokens", async () => {
    const { id } = await createAccount(admin, "SYSTEM");
    const subject = String(id);
    const forged = [
      jwt.sign({}, "another secret", { subject }),
      jwt.sign({}, "", { subject, algorithm: "none" }),
      jwt.sign({}, jwtSecret, { subject: "not a number" }),
      jwt.sign({}, jwtSecret),
    ];

    for (const token of forged) {
      expect((await postUser(token, newOfficer)).status).toBe(401);
    }
  });

  test("refuses a disabled user with a valid token", async () => {
    const { user, accessToken } = await createAndLogin(app, admin);
    await disable(user.id);

    const response = await postUser(accessToken, newOfficer);

    expect(response.status).toBe(403);
    expect(response.body.error.message).toBe("This account is disabled");
  });
});

describe("POST /admin/users", () => {
  test.each(["OFFICER", "ADMIN"])("creates an %s", async (role) => {
    const { user, accessToken } = await createAndLogin(app, admin);

    const response = await postUser(accessToken, { ...newOfficer, role });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({ role, contractorId: null });
    expect(response.body.user).not.toHaveProperty("passwordHash");
    expect((await auditRows("ACCOUNT_CREATED")).at(-1)).toMatchObject({
      ACTOR_ID: user.id,
      ACTOR_ROLE: "ADMIN",
      ENTITY_ID: response.body.user.id,
      NEW_VALUE: role,
    });
    await login(app, newOfficer.phone);
  });

  test("creates a contractor together with the company", async () => {
    const { accessToken } = await createAndLogin(app, admin);

    const response = await postUser(accessToken, newContractor);

    expect(response.status).toBe(201);
    expect(await query("SELECT id, company_name FROM contractors")).toEqual([
      {
        ID: response.body.user.contractorId,
        COMPANY_NAME: "Krishna Roadworks",
      },
    ]);
  });

  test("does not keep the company when the number is taken", async () => {
    const { accessToken } = await createAndLogin(app, admin);

    const response = await postUser(accessToken, {
      ...newContractor,
      phone: admin.phone,
    });

    expect(response.status).toBe(409);
    expect(await query("SELECT id FROM contractors")).toEqual([]);
  });

  test.each([
    ["a citizen", { ...newOfficer, role: "CITIZEN" }],
    ["an unknown role", { ...newOfficer, role: "MAYOR" }],
    ["a contractor without a company", { ...newOfficer, role: "CONTRACTOR" }],
    ["a weak password", { ...newOfficer, password: "short" }],
  ])("refuses %s", async (_description, body) => {
    const { accessToken } = await createAndLogin(app, admin);

    expect((await postUser(accessToken, body)).status).toBe(400);
  });
});

describe("PATCH /admin/users/:id", () => {
  test("changes a role at once and records it", async () => {
    const boss = await createAndLogin(app, admin);
    const staff = await createAndLogin(app, officer);
    expect((await postUser(staff.accessToken, {})).status).toBe(403);

    const response = await patchUser(boss.accessToken, staff.user.id, {
      role: "ADMIN",
    });

    expect(response.body.user.role).toBe("ADMIN");
    expect((await postUser(staff.accessToken, {})).status).toBe(400);
    expect(await auditRows("ROLE_CHANGED")).toEqual([
      {
        ACTOR_ID: boss.user.id,
        ACTOR_ROLE: "ADMIN",
        ENTITY_ID: staff.user.id,
        OLD_VALUE: "OFFICER",
        NEW_VALUE: "ADMIN",
      },
    ]);
  });

  test("disables an account and ends its sessions for good", async () => {
    const boss = await createAndLogin(app, admin);
    const { user, refreshToken } = await createAndLogin(app, citizen);

    await patchUser(boss.accessToken, user.id, { isActive: false });
    await patchUser(boss.accessToken, user.id, { isActive: true });

    const refresh = await request(app)
      .post("/auth/refresh")
      .send({ refreshToken });
    expect(refresh.status).toBe(401);
    expect(await auditRows("ACCOUNT_DISABLED")).toHaveLength(1);
    expect(await auditRows("ACCOUNT_ENABLED")).toHaveLength(1);
  });

  test("does not record a change that changes nothing", async () => {
    const boss = await createAndLogin(app, admin);
    const { id } = await createAccount(officer, "SYSTEM");

    await patchUser(boss.accessToken, id, { role: "OFFICER", isActive: true });

    expect(await auditRows("ROLE_CHANGED")).toEqual([]);
    expect(await auditRows("ACCOUNT_ENABLED")).toEqual([]);
  });

  test("refuses changes that are not allowed", async () => {
    const { user, accessToken } = await createAndLogin(app, admin);
    const { id } = await createAccount(citizen);
    const status = async (target: number | string, body: object) =>
      (await patchUser(accessToken, target, body)).status;

    expect(await status(user.id, { isActive: false })).toBe(409);
    expect(await status(id, { role: "ADMIN" })).toBe(409);
    expect(await status(id, { role: "CONTRACTOR" })).toBe(400);
    expect(await status(id, {})).toBe(400);
    expect(await status("abc", { isActive: false })).toBe(400);
    expect(await status(999999999, { isActive: false })).toBe(404);
  });
});

describe("seed", () => {
  const env = {
    SEED_ADMIN_PASSWORD: PASSWORD,
    SEED_OFFICER_PASSWORD: PASSWORD,
    SEED_CONTRACTOR_PASSWORD: PASSWORD,
  } as unknown as NodeJS.ProcessEnv;

  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  test("creates one account per staff role, and only once", async () => {
    await seed(seedAccounts(env));
    await seed(seedAccounts(env));

    expect(await query("SELECT role FROM users ORDER BY phone")).toEqual([
      { ROLE: "ADMIN" },
      { ROLE: "OFFICER" },
      { ROLE: "CONTRACTOR" },
    ]);
    await login(app, "9000000001");
  });

  test("names a missing password", () => {
    expect(() =>
      seedAccounts({ ...env, SEED_OFFICER_PASSWORD: undefined }),
    ).toThrow(/SEED_OFFICER_PASSWORD/);
  });
});
