import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clockText } from "@/app/(staff)/assign/clockText";
import { InboxList } from "@/app/(staff)/inbox/InboxList";
import type { Notification } from "@/lib/notifications";
import { SessionProvider } from "@/session/SessionProvider";
import { StaffScreen } from "@/session/StaffScreen";
import { UnreadProvider } from "@/session/UnreadProvider";

jest.mock("next/navigation", () => {
  const router = { replace: jest.fn(), push: jest.fn() };
  return { useRouter: () => router };
});
// jsdom cannot open a page.
beforeAll(() =>
  document.addEventListener("click", (event) => event.preventDefault()),
);

const ACTIVITY = "sadaksetu.lastActivity";
const MINUTE = 60_000;
const server = jest.fn<Promise<Response>, [string, RequestInit?]>();
let role: "OFFICER" | "ADMIN";
let unread: number;
let list: Notification[];

function answer(path: string): object {
  if (path === "/session/refresh") {
    return {
      accessToken: "a",
      user: { id: 2, role, fullName: "Test Person" },
    };
  }
  if (path.startsWith("/api/me/notifications?")) {
    const notifications = path.includes("show=unread")
      ? list.filter(({ isRead }) => !isRead)
      : list;
    return {
      notifications,
      page: 1,
      pageSize: 20,
      total: notifications.length,
      unread,
    };
  }
  return { unread };
}

const calls = (part: string) =>
  server.mock.calls.filter(([path]) => path.includes(part));

beforeEach(() => {
  role = "OFFICER";
  unread = 2;
  list = [];
  server.mockReset();
  server.mockImplementation(
    async (path) =>
      ({
        ok: true,
        status: 200,
        json: async () => answer(path),
        blob: async () => new Blob(),
      }) as Response,
  );
  global.fetch = server as unknown as typeof fetch;
  localStorage.setItem(ACTIVITY, String(Date.now()));
  setVisible(true);
});
afterEach(() => jest.useRealTimers());

function setVisible(isVisible: boolean) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: isVisible ? "visible" : "hidden",
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

const open = (page = <InboxList />) =>
  render(
    <SessionProvider idleMinutes={30}>
      <UnreadProvider>
        <StaffScreen title="Page">{page}</StaffScreen>
      </UnreadProvider>
    </SessionProvider>,
  );

function notification(changes: Partial<Notification>): Notification {
  return {
    id: 1,
    eventType: "DEADLINE_MISSED",
    message: null,
    isRead: false,
    createdAt: "2027-01-15T05:00:00.000Z",
    issueId: 12,
    issue: {
      reference: "SMKC-000012",
      status: "IN_PROGRESS",
      closureType: null,
    },
    lateCounts: null,
    jobCount: null,
    ...changes,
  };
}

const reminder = (
  overdue: number,
  visits: number,
  decisions: number,
  disputes = 0,
  reinspections = 0,
) =>
  notification({
    eventType: "REMINDER",
    issueId: null,
    issue: null,
    lateCounts: {
      overdue,
      visits,
      decisions,
      disputes,
      reinspections,
      siteChecks: 0,
    },
  });

const links = () =>
  within(screen.getByRole("article"))
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);

test("the bell shows how many messages are unread", async () => {
  open();
  const bell = await screen.findByRole("link", {
    name: "Notifications, 2 unread",
  });
  expect(bell).toHaveAttribute("href", "/inbox");
});

test.each([
  ["OFFICER", "DEADLINE_MISSED", "Deadline missed", "/assign/12"],
  ["OFFICER", "MISSED_PROGRESS", "No progress photo", "/assign/12"],
  [
    "OFFICER",
    "VISIT_LATE",
    "A repair is still waiting for a visit",
    "/evidence/12",
  ],
  ["ADMIN", "DEADLINE_MISSED", "Deadline missed", "/escalations/12"],
  [
    "ADMIN",
    "REPAIR_CHECKED",
    "Finding ready, waiting for a decision",
    "/repairs/12",
  ],
  [
    "ADMIN",
    "DECISION_LATE",
    "A repair is still waiting for a decision",
    "/repairs/12",
  ],
] as const)(
  "for an %s, %s opens the right page",
  async (who, type, title, href) => {
    role = who;
    list = [notification({ eventType: type })];
    open();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(links()).toEqual([[expect.any(String), href]]);
  },
);

test.each([
  { status: "RESOLVED", closureType: null },
  { status: "ACKNOWLEDGED", closureType: "REJECTED" },
] as const)("a job that has ended opens the report: %o", async (ended) => {
  list = [notification({ issue: { reference: "SMKC-000012", ...ended } })];
  open();
  await screen.findByText("Deadline missed");
  expect(links()).toEqual([["Open the report", "/review/12"]]);
});

test("a reminder links to each list", async () => {
  list = [reminder(3, 2, 0)];
  open();
  await screen.findByText("Reminder of what is late");
  expect(links()).toEqual([
    ["3 jobs overdue", "/assign"],
    ["2 repairs waiting for a visit", "/evidence"],
  ]);
});

test("a reminder for an Admin links to the escalations and the repairs", async () => {
  role = "ADMIN";
  list = [reminder(1, 0, 2)];
  open();
  await screen.findByText("Reminder of what is late");
  expect(links()).toEqual([
    ["1 job overdue", "/escalations"],
    ["2 repairs waiting for a decision", "/repairs"],
  ]);
});

test.each([
  [reminder(0, 0, 0, 2, 0), ["2 disputes waiting for a decision", "/disputes"]],
  [reminder(0, 0, 0, 0, 1), ["1 disputed repair to check again", "/evidence"]],
  [
    notification({ eventType: "DISPUTE_OPENED" }),
    ["Open the dispute", "/disputes/12"],
  ],
  [
    notification({ eventType: "REINSPECTION_ASKED" }),
    ["See the checks", "/evidence"],
  ],
])("a message about a dispute opens its page (%#)", async (entry, link) => {
  role = "ADMIN";
  list = [entry];
  open();
  await screen.findByRole("article");
  expect(links()).toEqual([link]);
});

test("marks one message as read when it is opened", async () => {
  const user = userEvent.setup();
  list = [notification({ id: 7 })];
  open();
  const link = await screen.findByRole("link", { name: "Open the job" });
  unread = 1;
  await user.click(link);
  expect(calls("/me/notifications/7/read")).toHaveLength(1);
  expect(
    await screen.findByRole("link", { name: "Notifications, 1 unread" }),
  ).toBeInTheDocument();
});

test("marks all as read, up to the newest one on the page", async () => {
  const user = userEvent.setup();
  list = [notification({ id: 9 }), notification({ id: 7 })];
  open();
  const button = await screen.findByRole("button", { name: "Mark all read" });
  unread = 0;
  await user.click(button);
  expect(calls("/me/notifications/read")[0][1]?.body).toBe('{"lastId":9}');
  expect(await screen.findByText("Nothing unread")).toBeInTheDocument();
});

test("shows only the unread ones", async () => {
  const user = userEvent.setup();
  list = [
    notification({ id: 9, isRead: true }),
    notification({ id: 7, eventType: "MISSED_PROGRESS" }),
  ];
  open();
  await screen.findByText("Deadline missed");
  await user.click(screen.getByRole("button", { name: "Unread" }));
  expect(await screen.findByText("No progress photo")).toBeInTheDocument();
  expect(screen.queryByText("Deadline missed")).not.toBeInTheDocument();
});

describe("the automatic refresh", () => {
  const wait = (minutes: number) =>
    act(() => jest.advanceTimersByTimeAsync(minutes * MINUTE));
  const counts = () => calls("unread-count").length;

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.setItem(ACTIVITY, String(Date.now()));
  });

  test("does not count as activity", async () => {
    open();
    await wait(0);
    await wait(29);
    expect(counts()).toBeGreaterThan(25);
    expect(screen.getByText("Test Person")).toBeInTheDocument();
    expect(calls("/session/logout")).toHaveLength(0);

    await wait(2);
    expect(screen.queryByText("Test Person")).not.toBeInTheDocument();
    expect(calls("/session/logout")).toHaveLength(1);

    const before = server.mock.calls.length;
    await wait(10);
    expect(server.mock.calls).toHaveLength(before);
  });

  test("stops in the background and runs when the tab is opened again", async () => {
    open();
    await wait(1);
    act(() => setVisible(false));
    const before = counts();
    await wait(10);
    expect(counts()).toBe(before);

    act(() => setVisible(true));
    expect(counts()).toBe(before + 1);
    await wait(1);
    expect(counts()).toBe(before + 2);
  });

  test("does not ask again after too long in the background", async () => {
    open();
    await wait(1);
    act(() => setVisible(false));
    const before = counts();
    jest.setSystemTime(Date.now() + 40 * MINUTE);
    act(() => setVisible(true));
    await wait(0);
    expect(counts()).toBe(before);
    expect(calls("/session/logout")).toHaveLength(1);
  });
});

test("a job that is in time again is not called late", () => {
  const job = { isPaused: false, isStartedLate: true };
  expect(clockText({ ...job, isOverdue: true, remainingDays: -2 })).toBe(
    "Started late, still overdue. Overdue by 2 working days",
  );
  expect(clockText({ ...job, isOverdue: false, remainingDays: 3 })).toBe(
    "3 working days left",
  );
});

test.each([
  ["ACTION_REQUESTED", "An Admin asks you to act on a late job"],
  ["ADMIN_MOVED_DEADLINE", "An Admin extended the deadline of a job"],
  ["ADMIN_REASSIGNED", "An Admin reassigned a job"],
])("tells an Officer about %s", async (eventType, title) => {
  list = [notification({ eventType, message: "Call the contractor" })];
  open();
  expect(await screen.findByText(title)).toBeInTheDocument();
  expect(screen.getByText("Call the contractor")).toBeInTheDocument();
  expect(links()).toEqual([["Open the job", "/assign/12"]]);
});

test("tells an Officer once how many jobs were handed over", async () => {
  list = [
    notification({
      eventType: "JOBS_HANDED_OVER",
      issueId: null,
      issue: null,
      jobCount: 3,
    }),
  ];
  open();
  await screen.findByText("3 open jobs were handed over to you");
  expect(links()).toEqual([["See your jobs", "/assign"]]);
});

test("tells an Admin that the password of another Admin was reset", async () => {
  role = "ADMIN";
  list = [
    notification({
      eventType: "ADMIN_PASSWORD_RESET",
      issueId: null,
      issue: null,
    }),
  ];
  open();
  await screen.findByText("The password of an Admin was reset");
  expect(links()).toEqual([["Staff accounts", "/staff"]]);
});

test("tells an Admin about an outage of the AI service", async () => {
  role = "ADMIN";
  list = [
    notification({
      eventType: "AI_UNAVAILABLE",
      issueId: null,
      issue: null,
    }),
  ];
  open();
  await screen.findByText(
    "The AI checks of photos have failed. Check the AI service.",
  );
  expect(within(screen.getByRole("article")).queryByRole("link")).toBeNull();
});
