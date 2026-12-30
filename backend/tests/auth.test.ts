import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app";
import { createAccount } from "../src/auth/accounts";
import { FAILED_LOGIN_BURST, LIMITS } from "../src/auth/limits";
import { closePool, query, withTransaction } from "../src/db/pool";
import {
  auditRows,
  citizen,
  createAndLogin,
  disable,
  login,
  PASSWORD,
} from "./accounts";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";

const newCitizen = {
  fullName: citizen.fullName,
  phone: citizen.phone,
  password: PASSWORD,
  privacyNoticeVersion: "2027-01",
};

let app: Express;

beforeAll(openTestDatabase);
afterAll(closePool);

beforeEach(async () => {
  await deleteTestData();
  app = createApp(loadTestConfig());
});

function post(path: string, body: object) {
  return request(app).post(path).send(body);
}

describe("POST /auth/register", () => {
  test("creates a citizen and records it", async () => {
    const response = await post("/auth/register", newCitizen);

    expect(response.status).toBe(201);
    expect(response.body.user).toEqual({
      id: expect.any(Number),
      role: "CITIZEN",
      fullName: "Asha Patil",
      phone: "9876543210",
      contractorId: null,
      isActive: true,
    });
    const id = response.body.user.id;
    expect(await auditRows("ACCOUNT_CREATED")).toEqual([
      {
        ACTOR_ID: id,
        ACTOR_ROLE: "CITIZEN",
        ENTITY_ID: id,
        OLD_VALUE: null,
        NEW_VALUE: "CITIZEN",
      },
    ]);
  });

  test("stores when the citizen agreed and to which notice", async () => {
    await post("/auth/register", newCitizen);

    const [row] = await query<{ PRIVACY_ACCEPTED_AT: Date }>(
      "SELECT privacy_accepted_at, privacy_notice_version FROM users",
    );
    expect(row).toMatchObject({ PRIVACY_NOTICE_VERSION: "2027-01" });
    const ageMs = Date.now() - row.PRIVACY_ACCEPTED_AT.getTime();
    expect(Math.abs(ageMs)).toBeLessThan(60_000);
  });

  test("stores no consent for an account made by an admin", async () => {
    await createAccount({ ...citizen, role: "OFFICER" }, "SYSTEM");

    expect(
      await query(
        "SELECT privacy_accepted_at, privacy_notice_version FROM users",
      ),
    ).toEqual([{ PRIVACY_ACCEPTED_AT: null, PRIVACY_NOTICE_VERSION: null }]);
  });

  test("stores a bcrypt hash, not the password", async () => {
    await post("/auth/register", newCitizen);

    const [row] = await query<{ PASSWORD_HASH: string }>(
      "SELECT password_hash FROM users",
    );
    expect(row.PASSWORD_HASH).toMatch(/^\$2b\$12\$/);
  });

  test("keeps a Marathi name", async () => {
    const fullName = "आशा पाटील";

    await post("/auth/register", { ...newCitizen, fullName });

    expect(await query("SELECT full_name FROM users")).toEqual([
      { FULL_NAME: fullName },
    ]);
  });

  test.each(["OFFICER", "ADMIN", "CONTRACTOR", "CITIZEN"])(
    "refuses a request that sets the role to %s",
    async (role) => {
      const response = await post("/auth/register", { ...newCitizen, role });

      expect(response.status).toBe(400);
      expect(await query("SELECT id FROM users")).toEqual([]);
    },
  );

  test.each([
    ["a short number", { phone: "987654321" }],
    ["a number starting with 5", { phone: "5876543210" }],
    ["a country code", { phone: "+919876543210" }],
    ["a short password", { password: "abc123" }],
    ["a password without a digit", { password: "potholes" }],
    ["a password without a letter", { password: "1234567890" }],
    ["a password longer than 72 bytes", { password: "a1".repeat(37) }],
    ["an empty name", { fullName: "  " }],
    ["a missing consent", { privacyNoticeVersion: undefined }],
    ["an unknown privacy notice", { privacyNoticeVersion: "1999-01" }],
  ])("refuses %s", async (_description, change) => {
    const response = await post("/auth/register", { ...newCitizen, ...change });

    expect(response.status).toBe(400);
    expect(await query("SELECT id FROM users")).toEqual([]);
  });

  test("refuses a number that is already registered", async () => {
    const responses = await Promise.all([
      post("/auth/register", newCitizen),
      post("/auth/register", newCitizen),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
  });
});

describe("POST /auth/login", () => {
  test("returns both tokens and records the login", async () => {
    const user = await createAccount(citizen);

    const response = await post("/auth/login", {
      phone: citizen.phone,
      password: PASSWORD,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      user,
    });
    expect(await auditRows("LOGIN")).toMatchObject([{ ACTOR_ID: user.id }]);
  });

  test("gives the same answer for a wrong password and an unknown number", async () => {
    await createAccount(citizen);

    const wrong = await post("/auth/login", {
      phone: citizen.phone,
      password: "wrong 1234",
    });
    const unknown = await post("/auth/login", {
      phone: "9999999999",
      password: PASSWORD,
    });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(await auditRows("LOGIN")).toEqual([]);
  });

  test("refuses a disabled user", async () => {
    const user = await createAccount(citizen);
    await disable(user.id);

    const response = await post("/auth/login", {
      phone: citizen.phone,
      password: PASSWORD,
    });

    expect(response.status).toBe(403);
    expect(response.body).not.toHaveProperty("accessToken");
  });

  test("records a burst of failed logins once", async () => {
    const user = await createAccount(citizen);

    for (let i = 0; i < FAILED_LOGIN_BURST.perPhone + 1; i++) {
      await post("/auth/login", { phone: citizen.phone, password: "wrong 1" });
    }

    expect(await auditRows("FAILED_LOGIN_BURST")).toMatchObject([
      { ACTOR_ID: null, ACTOR_ROLE: "SYSTEM", ENTITY_ID: user.id },
    ]);
  });

  test("records failed logins from one address across many numbers", async () => {
    for (let i = 0; i < FAILED_LOGIN_BURST.perIp; i++) {
      await post("/auth/login", { phone: `${9000000000 + i}`, password: "x" });
    }

    expect(await auditRows("FAILED_LOGIN_BURST")).toMatchObject([
      { ENTITY_ID: null },
    ]);
  }, 20000);
});

describe("POST /auth/refresh and /auth/logout", () => {
  test("gives a new access token", async () => {
    const { refreshToken, user } = await createAndLogin(app, citizen);

    const response = await post("/auth/refresh", { refreshToken });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ accessToken: expect.any(String), user });
  });

  test("stores only a hash of the refresh token", async () => {
    const { refreshToken } = await createAndLogin(app, citizen);

    const [row] = await query<{ TOKEN_HASH: string }>(
      "SELECT token_hash FROM refresh_tokens",
    );
    expect(row.TOKEN_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(row.TOKEN_HASH).not.toBe(refreshToken);
  });

  test("refresh fails after logout, but only on that device", async () => {
    const phone = await createAndLogin(app, citizen);
    const tablet = await login(app, citizen.phone);

    const logout = await post("/auth/logout", {
      refreshToken: phone.refreshToken,
    });

    expect(logout.status).toBe(204);
    const { refreshToken } = phone;
    expect((await post("/auth/refresh", { refreshToken })).status).toBe(401);
    expect(
      (await post("/auth/refresh", { refreshToken: tablet.refreshToken }))
        .status,
    ).toBe(200);
  });

  test("refresh fails when the refresh token has expired", async () => {
    const { refreshToken } = await createAndLogin(app, citizen);
    await withTransaction((connection) =>
      connection.execute(
        "UPDATE refresh_tokens SET expires_at = SYSTIMESTAMP - INTERVAL '1' SECOND",
      ),
    );

    const response = await post("/auth/refresh", { refreshToken });

    expect(response.status).toBe(401);
  });

  test("refresh fails for a disabled user", async () => {
    const { user, refreshToken } = await createAndLogin(app, citizen);
    await disable(user.id);

    const response = await post("/auth/refresh", { refreshToken });

    expect(response.status).toBe(403);
  });

  test("refresh fails for a made-up token", async () => {
    const response = await post("/auth/refresh", { refreshToken: "made-up" });

    expect(response.status).toBe(401);
  });
});

describe("rate limits", () => {
  test("stops login attempts on one number, even with the right password", async () => {
    await createAccount(citizen);
    const attempt = (password: string) =>
      post("/auth/login", { phone: citizen.phone, password });

    for (let i = 0; i < LIMITS.loginPerPhone.limit; i++) {
      expect((await attempt("wrong 1")).status).toBe(401);
    }

    const blocked = await attempt(PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.headers).toHaveProperty("retry-after");
    const other = { phone: "9999999999", password: "wrong 1" };
    expect((await post("/auth/login", other)).status).toBe(401);
  }, 20000);

  test("stops registration attempts on one number", async () => {
    await createAccount(citizen);

    for (let i = 0; i < LIMITS.registerPerPhone.limit; i++) {
      expect((await post("/auth/register", newCitizen)).status).toBe(409);
    }

    expect((await post("/auth/register", newCitizen)).status).toBe(429);
  }, 20000);

  test.each([
    ["/auth/login", LIMITS.loginPerIp.limit],
    ["/auth/register", LIMITS.registerPerIp.limit],
  ])("stops too many requests to %s from one address", async (path, limit) => {
    for (let i = 0; i < limit; i++) {
      expect((await post(path, {})).status).toBe(400);
    }

    expect((await post(path, {})).status).toBe(429);
  });
});
