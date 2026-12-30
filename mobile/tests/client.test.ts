import { signOut } from "../src/api/accounts";
import { ApiError, callApi } from "../src/api/client";
import {
  currentSession,
  loadSession,
  saveSession,
  type Session,
} from "../src/session/session";

const session: Session = {
  user: { id: 7, role: "CITIZEN", fullName: "Asha Patil", phone: "9876543210" },
  accessToken: "old",
  refreshToken: "refresh",
};

const API = "http://192.168.1.20:3000";
const fetchMock = jest.fn();

function answer(status: number, body: object): Response {
  return {
    status,
    ok: status < 400,
    json: async () => body,
  } as Response;
}

function expired(): Response {
  return answer(401, { error: { message: "Sign in again" } });
}

function callsTo(path: string) {
  return fetchMock.mock.calls.filter(([url]) => url === API + path);
}

beforeEach(async () => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
  await saveSession(session);
});

test("renews an expired login and repeats the request", async () => {
  fetchMock
    .mockResolvedValueOnce(expired())
    .mockResolvedValueOnce(answer(200, { accessToken: "new" }))
    .mockResolvedValueOnce(answer(200, { issues: [] }));

  await expect(callApi("/issues/mine")).resolves.toEqual({ issues: [] });

  const [first, second] = callsTo("/issues/mine");
  expect(first[1].headers.Authorization).toBe("Bearer old");
  expect(second[1].headers.Authorization).toBe("Bearer new");
  expect(callsTo("/auth/refresh")[0][1].body).toBe(
    JSON.stringify({ refreshToken: "refresh" }),
  );
  await loadSession();
  expect(currentSession()).toEqual({ ...session, accessToken: "new" });
});

test("renews once for requests that fail together", async () => {
  fetchMock.mockImplementation(async (url, { headers }) => {
    if (url === `${API}/auth/refresh`) {
      return answer(200, { accessToken: "new" });
    }
    return headers.Authorization === "Bearer new" ? answer(200, {}) : expired();
  });

  await Promise.all([callApi("/issues/1"), callApi("/issues/2")]);

  expect(callsTo("/auth/refresh")).toHaveLength(1);
});

test("signs out when the login cannot be renewed", async () => {
  fetchMock.mockResolvedValue(expired());

  await expect(callApi("/issues/mine")).rejects.toMatchObject({ status: 401 });

  expect(currentSession()).toBeNull();
});

test("stays signed in when the connection fails during a renewal", async () => {
  fetchMock
    .mockResolvedValueOnce(expired())
    .mockRejectedValueOnce(new TypeError("Network request failed"));

  await expect(callApi("/issues/mine")).rejects.toMatchObject({ status: 0 });

  expect(currentSession()).toEqual(session);
});

test("passes on the message and code of the API", async () => {
  fetchMock.mockResolvedValue(
    answer(400, { error: { message: "Too far away", code: "OUTSIDE_CITY" } }),
  );

  const error = await callApi("/issues").catch((reason) => reason);

  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({
    status: 400,
    message: "Too far away",
    code: "OUTSIDE_CITY",
  });
});

test("does not show the text of a server error", async () => {
  fetchMock.mockResolvedValue(answer(500, { error: { message: "ORA-1" } }));

  await expect(callApi("/issues")).rejects.toThrow(/on our side/);
});

test("signs out on the phone even without a connection", async () => {
  fetchMock.mockRejectedValue(new TypeError("Network request failed"));

  await signOut();

  expect(currentSession()).toBeNull();
  expect(callsTo("/auth/logout")).toHaveLength(1);
});
