import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginForm } from "@/app/(staff)/login/LoginForm";
import { getJson } from "@/lib/api";
import { SessionProvider } from "@/session/SessionProvider";
import { StaffScreen } from "@/session/StaffScreen";

const replace = jest.fn();
const router = { replace };
jest.mock("next/navigation", () => ({ useRouter: () => router }));

const OFFICER = { id: 2, role: "OFFICER", fullName: "Test Officer" };
const ACTIVITY = "sadaksetu.lastActivity";
const MINUTE = 60_000;

const server = jest.fn<Promise<Response>, [string, RequestInit?]>();

function reply(status: number, body: object = {}) {
  return {
    ok: status < 400,
    status,
    json: async () => body,
  } as Response;
}

function answers(routes: Record<string, () => Response>) {
  server.mockImplementation(async (path) => {
    const route = routes[path];
    if (!route) {
      throw new Error(`No answer for ${path}`);
    }
    return route();
  });
}

const calls = (path: string) =>
  server.mock.calls.filter(([called]) => called === path).length;

beforeEach(() => {
  global.fetch = server as unknown as typeof fetch;
  server.mockReset();
  replace.mockReset();
  localStorage.clear();
});

afterEach(() => jest.useRealTimers());

function renderQueue() {
  return render(
    <SessionProvider idleMinutes={30}>
      <StaffScreen role="OFFICER" title="Review queue">
        The queue
      </StaffScreen>
    </SessionProvider>,
  );
}

const signedIn = {
  "/session/refresh": () => reply(200, { accessToken: "a", user: OFFICER }),
  "/session/logout": () => reply(204),
};

test("signs in and stores nothing but the time of the last activity", async () => {
  const user = userEvent.setup();
  answers({
    "/session/logout": () => reply(204),
    "/session/login": () =>
      reply(200, { accessToken: "secret", user: OFFICER }),
  });
  render(
    <SessionProvider idleMinutes={30}>
      <LoginForm />
    </SessionProvider>,
  );

  await user.type(await screen.findByLabelText("Mobile number"), "9000000002");
  await user.type(screen.getByLabelText("Password"), "road 1234");
  await user.dblClick(screen.getByRole("button", { name: "Sign in" }));

  await waitFor(() => expect(replace).toHaveBeenCalledWith("/review"));
  expect(calls("/session/login")).toBe(1);
  expect(Object.keys(localStorage)).toEqual([ACTIVITY]);
  expect(localStorage.getItem(ACTIVITY)).toMatch(/^\d+$/);
  expect(sessionStorage).toHaveLength(0);
});

test("checks the fields and shows the message of the API", async () => {
  const user = userEvent.setup();
  answers({
    "/session/logout": () => reply(204),
    "/session/login": () =>
      reply(401, { error: { message: "Wrong mobile number or password" } }),
  });
  render(
    <SessionProvider idleMinutes={30}>
      <LoginForm />
    </SessionProvider>,
  );

  await user.click(await screen.findByRole("button", { name: "Sign in" }));
  expect(screen.getByLabelText("Mobile number")).toBeInvalid();
  expect(calls("/session/login")).toBe(0);

  await user.type(screen.getByLabelText("Mobile number"), "9000000002");
  await user.type(screen.getByLabelText("Password"), "wrong");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Wrong mobile number or password",
  );
});

test("keeps the login after a reload", async () => {
  localStorage.setItem(ACTIVITY, String(Date.now() - 5 * MINUTE));
  answers(signedIn);
  renderQueue();

  expect(await screen.findByText("The queue")).toBeInTheDocument();
  expect(screen.getByText("Test Officer")).toBeInTheDocument();
});

test("an Admin is sent to the repairs to approve", async () => {
  localStorage.setItem(ACTIVITY, String(Date.now()));
  answers({
    "/session/refresh": () =>
      reply(200, { accessToken: "a", user: { ...OFFICER, role: "ADMIN" } }),
  });
  renderQueue();

  await waitFor(() => expect(replace).toHaveBeenCalledWith("/repairs"));
  expect(screen.queryByText("The queue")).not.toBeInTheDocument();
});

test("signs out after 30 minutes without activity", async () => {
  jest.useFakeTimers();
  localStorage.setItem(ACTIVITY, String(Date.now()));
  answers(signedIn);
  renderQueue();
  await act(() => jest.advanceTimersByTimeAsync(0));
  expect(screen.getByText("The queue")).toBeInTheDocument();

  await act(() => jest.advanceTimersByTimeAsync(29 * MINUTE));
  act(() => void window.dispatchEvent(new Event("keydown")));
  await act(() => jest.advanceTimersByTimeAsync(29 * MINUTE));
  expect(screen.getByText("The queue")).toBeInTheDocument();
  expect(calls("/session/logout")).toBe(0);

  await act(() => jest.advanceTimersByTimeAsync(2 * MINUTE));
  expect(screen.queryByText("The queue")).not.toBeInTheDocument();
  expect(calls("/session/logout")).toBe(1);
  expect(replace).toHaveBeenCalledWith("/login");
});

test("the first key after a long break does not keep the login", async () => {
  localStorage.setItem(ACTIVITY, String(Date.now()));
  answers(signedIn);
  renderQueue();
  await screen.findByText("The queue");

  // As if the computer had been asleep, when no timer runs.
  localStorage.setItem(ACTIVITY, String(Date.now() - 31 * MINUTE));
  await act(async () => void window.dispatchEvent(new Event("keydown")));

  expect(calls("/session/logout")).toBe(1);
  expect(screen.queryByText("The queue")).not.toBeInTheDocument();
});

test("does not restore a login after a long break", async () => {
  localStorage.setItem(ACTIVITY, String(Date.now() - 31 * MINUTE));
  answers(signedIn);
  renderQueue();

  await waitFor(() => expect(replace).toHaveBeenCalledWith("/login"));
  expect(calls("/session/refresh")).toBe(0);
  expect(calls("/session/logout")).toBe(1);
});

test("signs out when another tab does", async () => {
  localStorage.setItem(ACTIVITY, String(Date.now()));
  answers(signedIn);
  renderQueue();
  await screen.findByText("The queue");

  await act(
    async () =>
      void window.dispatchEvent(
        new StorageEvent("storage", { key: ACTIVITY, newValue: null }),
      ),
  );

  expect(screen.queryByText("The queue")).not.toBeInTheDocument();
});

test("the button signs out", async () => {
  const user = userEvent.setup();
  localStorage.setItem(ACTIVITY, String(Date.now()));
  answers(signedIn);
  renderQueue();

  await user.click(await screen.findByRole("button", { name: "Sign out" }));

  expect(calls("/session/logout")).toBe(1);
  expect(localStorage).toHaveLength(0);
  expect(replace).toHaveBeenCalledWith("/login");
});

test("offers another try when the server cannot be reached", async () => {
  const user = userEvent.setup();
  localStorage.setItem(ACTIVITY, String(Date.now()));
  answers({ "/session/refresh": () => reply(502) });
  renderQueue();
  const retry = await screen.findByRole("button", { name: "Try again" });

  answers(signedIn);
  await user.click(retry);

  expect(await screen.findByText("The queue")).toBeInTheDocument();
});

test("renews an expired access token once for several requests", async () => {
  localStorage.setItem(ACTIVITY, String(Date.now()));
  answers(signedIn);
  renderQueue();
  await screen.findByText("The queue");
  server.mockClear();

  let token = "a";
  server.mockImplementation(async (path, init) => {
    if (path === "/session/refresh") {
      token = "b";
      return reply(200, { accessToken: token, user: OFFICER });
    }
    const { Authorization } = init!.headers as Record<string, string>;
    return Authorization === "Bearer b" ? reply(200, { path }) : reply(401);
  });

  expect(
    await Promise.all([getJson("/officer/1"), getJson("/officer/2")]),
  ).toEqual([{ path: "/api/officer/1" }, { path: "/api/officer/2" }]);
  expect(calls("/session/refresh")).toBe(1);
});

test("goes to the login page when the login has ended", async () => {
  localStorage.setItem(ACTIVITY, String(Date.now()));
  answers(signedIn);
  renderQueue();
  await screen.findByText("The queue");

  answers({
    "/session/refresh": () => reply(401),
    "/api/officer/queue": () => reply(401),
  });
  await act(() => expect(getJson("/officer/queue")).rejects.toThrow(/Sign in/));

  expect(replace).toHaveBeenCalledWith("/login");
});
