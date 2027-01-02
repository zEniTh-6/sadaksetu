import { AppState, type AppStateStatus } from "react-native";
import * as client from "../src/api/client";
import { findInbox, type Notification } from "../src/api/notifications";
import { inboxEntry } from "../src/inbox/entry";
import { refreshWhileInUse } from "../src/inbox/refreshWhileInUse";

function notification(changes: Partial<Notification> = {}): Notification {
  return {
    id: 1,
    eventType: "ISSUE_RESOLVED",
    message: null,
    isRead: false,
    createdAt: "2027-01-15T05:00:00.000Z",
    issueId: 12,
    issue: {
      reference: "SMKC-000012",
      status: "RESOLVED",
      closureType: null,
      isOwnReport: true,
      isOwnOpenJob: true,
    },
    lateCounts: null,
    jobCount: null,
    ...changes,
  };
}

const reminder = (
  overdue: number,
  visits: number,
  reinspections = 0,
  siteChecks = 0,
) =>
  notification({
    eventType: "REMINDER",
    issueId: null,
    issue: null,
    lateCounts: {
      overdue,
      visits,
      decisions: 0,
      disputes: 0,
      reinspections,
      siteChecks,
    },
  });

describe("what a message opens", () => {
  test("an Officer reads what an Admin did, and works on it in the dashboard", () => {
    const entry = inboxEntry(
      notification({ eventType: "ACTION_REQUESTED" }),
      "OFFICER",
    );
    expect(entry.title).toBe("An Admin asks you to act on a late job");
    expect(entry.path).toBeUndefined();
    const handedOver = (jobCount: number) =>
      inboxEntry(
        notification({
          eventType: "JOBS_HANDED_OVER",
          issueId: null,
          issue: null,
          jobCount,
        }),
        "OFFICER",
      ).title;
    expect(handedOver(1)).toBe("1 open job was handed over to you");
    expect(handedOver(4)).toBe("4 open jobs were handed over to you");
  });

  test("a report, but only for the person who sent it", () => {
    const eventType = "ISSUE_ACCEPTED";
    expect(inboxEntry(notification({ eventType }), "CITIZEN").path).toBe(
      "/my-reports/12",
    );
    const issue = { ...notification().issue!, isOwnReport: false };
    expect(
      inboxEntry(notification({ eventType, issue }), "CITIZEN").path,
    ).toBeUndefined();
  });

  test("a doubt about the photo opens the report", () => {
    const entry = inboxEntry(
      notification({ eventType: "PHOTO_DOUBTED" }),
      "CITIZEN",
    );
    expect(entry).toMatchObject({
      title: "Does your photo show the road?",
      path: "/my-reports/12",
    });
  });

  test("the question about a repair, also for people who support it", () => {
    const issue = { ...notification().issue!, isOwnReport: false };
    expect(inboxEntry(notification({ issue }), "CITIZEN")).toEqual({
      icon: "checkCircle",
      title: "Repair verified. Is it fixed?",
      path: "/feedback/12",
    });
    for (const eventType of ["DISPUTE_DISMISSED", "ISSUE_REOPENED"]) {
      const entry = inboxEntry(notification({ eventType, issue }), "CITIZEN");
      expect(entry.path).toBe("/feedback/12");
    }
  });

  test("a job, unless the contractor no longer has it", () => {
    const pathOf = (eventType: string) =>
      inboxEntry(notification({ eventType }), "CONTRACTOR").path;
    expect(pathOf("JOB_ASSIGNED")).toBe("/jobs/12");
    expect(pathOf("JOB_TAKEN_AWAY")).toBeUndefined();
    expect(pathOf("REPAIR_APPROVED")).toBeUndefined();

    const ended = { ...notification().issue!, isOwnOpenJob: false };
    expect(
      inboxEntry(
        notification({ eventType: "JOB_ASSIGNED", issue: ended }),
        "CONTRACTOR",
      ),
    ).toEqual({
      icon: "assignment",
      title: "You have a new job",
      note: "This job has ended.",
    });
  });

  test("a visit for an Officer, and nothing for a job", () => {
    const pathOf = (eventType: string) =>
      inboxEntry(notification({ eventType }), "OFFICER").path;
    expect(pathOf("VISIT_LATE")).toBe("/visits/12");
    expect(pathOf("DEADLINE_MISSED")).toBeUndefined();
    expect(pathOf("REINSPECTION_ASKED")).toBe("/todays-visits");
  });

  test("a message of an unknown type still shows", () => {
    expect(
      inboxEntry(notification({ eventType: "NEW_TYPE" }), "CITIZEN").title,
    ).toBe("Message from SMKC");
  });
});

test("a reminder sums up what is late", () => {
  expect(inboxEntry(reminder(3, 2), "OFFICER")).toMatchObject({
    title: "Reminder: 3 jobs overdue, 2 repairs waiting for a visit",
    path: "/todays-visits",
  });
  expect(inboxEntry(reminder(1, 0), "OFFICER")).toEqual({
    icon: "schedule",
    title: "Reminder: 1 job overdue",
    path: undefined,
  });
  expect(inboxEntry(reminder(0, 0, 1), "OFFICER")).toMatchObject({
    title: "Reminder: 1 disputed repair to check again",
    path: "/todays-visits",
  });
  expect(inboxEntry(reminder(0, 0, 0, 1), "OFFICER")).toMatchObject({
    title: "Reminder: 1 report waiting for a site check",
    path: "/todays-visits",
  });
});

test("shows a message once when it moved to the next page", async () => {
  const page = (...ids: number[]) => ({
    notifications: ids.map((id) => notification({ id })),
    total: 4,
    unread: 4,
  });
  jest
    .spyOn(client, "callApi")
    .mockResolvedValueOnce(page(4, 3))
    .mockResolvedValueOnce(page(3, 2));
  const { notifications } = await findInbox("all", 2);
  expect(notifications.map(({ id }) => id)).toEqual([4, 3, 2]);
});

describe("the refresh", () => {
  let change: (state: AppStateStatus) => void;
  const remove = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    AppState.currentState = "active";
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation((_type, listener) => {
        change = listener as typeof change;
        return { remove } as never;
      });
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test("stops in the background and runs when the app is opened again", () => {
    const run = jest.fn();
    const stop = refreshWhileInUse(run);
    jest.advanceTimersByTime(120_000);
    expect(run).toHaveBeenCalledTimes(2);

    change("background");
    jest.advanceTimersByTime(600_000);
    expect(run).toHaveBeenCalledTimes(2);

    change("active");
    expect(run).toHaveBeenCalledTimes(3);
    jest.advanceTimersByTime(60_000);
    expect(run).toHaveBeenCalledTimes(4);

    stop();
    jest.advanceTimersByTime(600_000);
    expect(run).toHaveBeenCalledTimes(4);
    expect(remove).toHaveBeenCalled();
  });
});
