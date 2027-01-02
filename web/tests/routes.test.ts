/** @jest-environment node */
import { NextRequest } from "next/server";
import { DELETE, GET, PATCH, POST, PUT } from "@/app/api/[...path]/route";
import { POST as login } from "@/app/session/login/route";
import { POST as logout } from "@/app/session/logout/route";
import { POST as refresh } from "@/app/session/refresh/route";

const OFFICER = { id: 2, role: "OFFICER", fullName: "Test Officer" };
const COOKIE = "sadaksetu_refresh=stored-token; other=1";

const backend = jest.fn<Promise<Response>, [string, RequestInit]>();

beforeEach(() => {
  process.env.API_URL = "http://backend.test:3000/";
  global.fetch = backend as unknown as typeof fetch;
  backend.mockReset();
});

afterEach(() => jest.replaceProperty(process, "env", { ...process.env }));

function request(
  path: string,
  init: ConstructorParameters<typeof NextRequest>[1] = {},
) {
  return new NextRequest(`http://dashboard.test${path}`, {
    method: "POST",
    ...init,
  });
}

function pass(
  handler: typeof GET,
  path: string,
  init: ConstructorParameters<typeof NextRequest>[1] = {},
) {
  const parts = path.split("?")[0].split("/").slice(1);
  return handler(request(`/api${path}`, init), {
    params: Promise.resolve({ path: parts.map(decodeURIComponent) }),
  });
}

function sentHeaders(): Record<string, string> {
  return Object.fromEntries(
    (backend.mock.calls[0][1].headers as Headers).entries(),
  );
}

describe("the /api pass-through", () => {
  test("sends the access token on, but no cookie", async () => {
    backend.mockResolvedValue(Response.json({ issues: [] }));

    const response = await pass(GET, "/officer/queue?page=2", {
      method: "GET",
      headers: {
        Authorization: "Bearer access",
        Cookie: COOKIE,
        Host: "evil.test",
        "X-Forwarded-Host": "evil.test",
      },
    });

    expect(await response.json()).toEqual({ issues: [] });
    expect(backend.mock.calls[0][0]).toBe(
      "http://backend.test:3000/officer/queue?page=2",
    );
    expect(sentHeaders()).toEqual({ authorization: "Bearer access" });
  });

  test.each([
    "//evil.test/officer",
    "/http:%2F%2Fevil.test/officer",
    "/officer/../auth/login",
    "/officer/%2e%2e/auth/login",
    "/auth/login",
    "/auth/refresh",
    "/admin/settings",
    "/admin",
    "/admin/repairs/../users",
    "/admin/repairs%2F..%2Fusers",
  ])("does not send %s anywhere", async (path) => {
    const response = await pass(POST, path);

    expect(response.status).toBe(404);
    expect(backend).not.toHaveBeenCalled();
  });

  test("sends only the Admin addresses that a page needs", async () => {
    backend.mockResolvedValue(Response.json({ issue: {} }));

    await pass(POST, "/admin/repairs/1/approve");

    expect(backend.mock.calls[0][0]).toBe(
      "http://backend.test:3000/admin/repairs/1/approve",
    );
  });

  test.each([
    "/me/notifications",
    "/admin/disputes/1",
    "/admin/rejections/1",
    "/admin/causes/dispute/1",
    "/admin/overview",
    "/admin/issues?list=REPORTED",
    "/admin/jobs?list=OPEN",
    "/admin/escalations/1",
    "/admin/audit-log?page=2",
    "/admin/users",
    "/admin/contractors/1/sessions",
    "/admin/calendar",
  ])("sends %s to the backend", async (path) => {
    backend.mockResolvedValue(Response.json({}));
    await pass(GET, path, { method: "GET" });
    expect(backend.mock.calls[0][0]).toBe(`http://backend.test:3000${path}`);
  });

  test.each([
    ["PATCH", PATCH, "/admin/users/1"],
    ["PUT", PUT, "/admin/calendar/1"],
    ["DELETE", DELETE, "/admin/calendar/1"],
  ] as const)("sends a %s request as it is", async (method, handler, path) => {
    backend.mockResolvedValue(new Response(null, { status: 204 }));

    const response = await pass(handler, path, { method });

    expect(backend.mock.calls[0][1].method).toBe(method);
    expect(response.status).toBe(204);
  });

  test("always stays on API_URL", async () => {
    backend.mockImplementation(async () => Response.json({}));

    await pass(GET, "/officer/@evil.test%2F..%2F..", { method: "GET" });

    expect(new URL(backend.mock.calls[0][0]).origin).toBe(
      "http://backend.test:3000",
    );
  });

  test("does not follow a redirect", async () => {
    backend.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { Location: "http://evil.test" },
      }),
    );

    const response = await pass(GET, "/officer/queue", { method: "GET" });

    expect(backend.mock.calls[0][1].redirect).toBe("manual");
    expect(response.status).toBe(502);
    expect(response.headers.get("location")).toBeNull();
  });

  test("passes on errors and leaves out cookies of the backend", async () => {
    backend.mockResolvedValue(
      Response.json(
        { error: { message: "This flag is already confirmed." } },
        { status: 409, headers: { "Set-Cookie": "a=b" } },
      ),
    );

    const response = await pass(POST, "/officer/issues/1/accept");

    expect(response.status).toBe(409);
    expect((await response.json()).error.message).toMatch(/already confirmed/);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("says so when the backend cannot be reached", async () => {
    backend.mockRejectedValue(new TypeError("fetch failed"));

    const response = await pass(GET, "/officer/queue", { method: "GET" });

    expect(response.status).toBe(502);
    expect((await response.json()).error.message).toMatch(/cannot be reached/);
  });
});

describe("login", () => {
  const credentials = JSON.stringify({ phone: "9000000002", password: "x" });

  test("keeps the refresh token in a cookie that scripts cannot read", async () => {
    backend.mockResolvedValue(
      Response.json({
        accessToken: "access",
        refreshToken: "secret-token",
        user: OFFICER,
      }),
    );

    const response = await login(
      request("/session/login", { body: credentials }),
    );

    expect(await response.json()).toEqual({
      accessToken: "access",
      user: OFFICER,
    });
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toMatch(/^sadaksetu_refresh=secret-token;/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=strict/i);
    // No end date, so that it ends with the browser.
    expect(cookie).not.toMatch(/Expires|Max-Age/i);
    expect(cookie).not.toMatch(/Secure/i);
  });

  test("the cookie is Secure in production", async () => {
    jest.replaceProperty(process, "env", {
      ...process.env,
      NODE_ENV: "production",
    });
    backend.mockResolvedValue(
      Response.json({
        accessToken: "access",
        refreshToken: "secret-token",
        user: OFFICER,
      }),
    );

    const response = await login(
      request("/session/login", { body: credentials }),
    );

    expect(response.headers.get("set-cookie")).toMatch(/Secure/i);
  });

  test("refuses a citizen and ends that login again", async () => {
    backend.mockImplementation(async (url) =>
      url.endsWith("/auth/login")
        ? Response.json({
            accessToken: "access",
            refreshToken: "secret-token",
            user: { ...OFFICER, role: "CITIZEN" },
          })
        : new Response(null, { status: 204 }),
    );

    const response = await login(
      request("/session/login", { body: credentials }),
    );

    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).not.toMatch(/token/i);
    expect(response.headers.get("set-cookie")).toBeNull();
    const [url, init] = backend.mock.calls[1];
    expect(url).toBe("http://backend.test:3000/auth/logout");
    expect(init.body).toBe('{"refreshToken":"secret-token"}');
  });

  test("passes on a wrong password", async () => {
    backend.mockResolvedValue(
      Response.json({ error: { message: "Wrong" } }, { status: 401 }),
    );

    const response = await login(
      request("/session/login", { body: credentials }),
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { message: "Wrong" } });
  });
});

describe("refresh", () => {
  test("returns a new access token for the cookie", async () => {
    backend.mockResolvedValue(
      Response.json({ accessToken: "new", user: OFFICER }),
    );

    const response = await refresh(
      request("/session/refresh", { headers: { Cookie: COOKIE } }),
    );

    expect(await response.json()).toEqual({
      accessToken: "new",
      user: OFFICER,
    });
    expect(backend.mock.calls[0][1].body).toBe(
      '{"refreshToken":"stored-token"}',
    );
    expect(sentHeaders()).toEqual({ "content-type": "application/json" });
  });

  test("clears a cookie that no longer works", async () => {
    backend.mockResolvedValue(Response.json({}, { status: 401 }));

    const response = await refresh(
      request("/session/refresh", { headers: { Cookie: COOKIE } }),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toMatch(/refresh=;.*Max-Age=0/i);
  });

  test("keeps the cookie when the backend is down", async () => {
    backend.mockRejectedValue(new TypeError("fetch failed"));

    const response = await refresh(
      request("/session/refresh", { headers: { Cookie: COOKIE } }),
    );

    expect(response.status).toBe(502);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("needs the cookie", async () => {
    expect((await refresh(request("/session/refresh"))).status).toBe(401);
    expect(backend).not.toHaveBeenCalled();
  });
});

describe("logout", () => {
  test.each([
    ["the backend answers", async () => new Response(null, { status: 204 })],
    ["the backend is down", async () => Promise.reject(new TypeError("down"))],
  ])("clears the cookie when %s", async (_name, answer) => {
    backend.mockImplementation(answer);

    const response = await logout(
      request("/session/logout", { headers: { Cookie: COOKIE } }),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toMatch(
      /^sadaksetu_refresh=;.*Max-Age=0/i,
    );
    expect(backend.mock.calls[0][0]).toBe(
      "http://backend.test:3000/auth/logout",
    );
  });
});
