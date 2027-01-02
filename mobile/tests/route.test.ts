import * as Location from "expo-location";
import type { QueuedItem } from "../src/offline/actions";
import {
  clearSession,
  saveSession,
  type Session,
} from "../src/session/session";
import { readCopy, saveCopy } from "../src/lib/savedCopy";
import {
  createPlan,
  formatDistance,
  moveStop,
  readRoute,
  readStops,
  skipStop,
  suggestOrder,
  unskipStop,
  updatePlan,
  urgencyText,
  withQueuedWork,
  type RoutePlan,
  type Stop,
} from "../src/visits/route";
import { findRouteStart } from "../src/visits/routeStart";

jest.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const NOW = new Date("2027-01-20T04:30:00.000Z");
const NEXT_DAY = new Date("2027-01-21T04:30:00.000Z");
const HERE = { latitude: 16.85, longitude: 74.58 };

// Each step is about 111 m to the north.
function stop(key: string, steps: number, changes: Partial<Stop> = {}): Stop {
  return {
    key,
    kind: "REPAIR",
    path: "/visits/1",
    reference: key,
    description: "Deep pothole",
    thumbnailUrl: "/t",
    latitude: HERE.latitude + steps / 1000,
    longitude: HERE.longitude,
    level: "NORMAL",
    priority: "NORMAL",
    priorityName: "Normal",
    deadline: "2027-01-25",
    waitingSince: "2027-01-19T04:30:00.000Z",
    reason: null,
    isHighRisk: false,
    isWaitingLong: false,
    isStarted: false,
    otherStartedAt: null,
    ...changes,
  };
}
const danger = (key: string, steps: number, changes: Partial<Stop> = {}) =>
  stop(key, steps, { level: "DANGER", priority: "HIGH", ...changes });
const late = (key: string, steps: number, changes: Partial<Stop> = {}) =>
  stop(key, steps, { level: "LATE", isWaitingLong: true, ...changes });
const keys = (stops: Stop[]) => stops.map(({ key }) => key).join(" ");
const orderOf = (plan: RoutePlan) => plan.order.join(" ");

describe("the suggested order", () => {
  test("of 8 visits across the city has the high priority first, then the nearest", () => {
    const stops = [
      stop("a", 30),
      stop("b", 5),
      stop("c", 12),
      danger("far", 90),
      stop("d", 60),
      stop("e", 80),
      stop("f", 20),
      stop("g", 1),
    ];
    expect(keys(suggestOrder(stops, HERE))).toBe("far e d a f c b g");
  });

  test("puts a dangerous visit before a nearer one that only waits too long", () => {
    const stops = [
      late("late1", 1),
      late("late2", 2),
      danger("high", 50),
      danger("risk", 40, { priority: null, isHighRisk: true }),
      stop("normal", 0),
    ];
    expect(keys(suggestOrder(stops, HERE))).toBe(
      "risk high late2 late1 normal",
    );
  });

  test("without a location goes by priority, then deadline, then the wait", () => {
    const stops = [
      stop("low", 1, { priority: "LOW", deadline: "2027-01-20" }),
      stop("later", 1),
      stop("report", 1, { priority: null, deadline: null }),
      stop("older", 1, {
        priority: null,
        deadline: null,
        waitingSince: "2027-01-18T04:30:00.000Z",
      }),
      stop("sooner", 9, { deadline: "2027-01-22" }),
      danger("high", 99, { deadline: "2027-02-20" }),
      late("late", 2),
    ];
    expect(keys(suggestOrder(stops))).toBe(
      "high late sooner later older report low",
    );
    const plan = createPlan(stops, undefined, NOW);
    expect(plan).toMatchObject({
      isByDistance: false,
      orderedAt: NOW.toISOString(),
    });
  });

  test("begins with what was started", () => {
    const stops = [danger("high", 1), stop("mine", 50, { isStarted: true })];
    expect(keys(suggestOrder(stops, HERE))).toBe("mine high");
    expect(keys(suggestOrder(stops))).toBe("mine high");
  });

  test("names why a visit is at the top", () => {
    expect(urgencyText(danger("a", 1))).toBe("High priority");
    expect(urgencyText(danger("a", 1, { isHighRisk: true }))).toBe("High risk");
    expect(urgencyText(late("a", 1))).toBe("Waiting too long");
    expect(urgencyText(stop("a", 1))).toBeNull();
    expect(formatDistance(324)).toBe("320 m");
    expect(formatDistance(1260)).toBe("1.3 km");
  });
});

describe("the plan of the day", () => {
  const stops = [stop("a", 1), stop("b", 2), stop("c", 3)];
  const plan = createPlan(stops, HERE, NOW);

  test("keeps the order of the Officer, and ends at the edges", () => {
    const moved = moveStop(plan, "c", -1);
    expect(orderOf(moved)).toBe("a c b");
    expect(moved.isChanged).toBe(true);
    expect(moveStop(plan, "a", -1)).toBe(plan);
    expect(moveStop(plan, "c", 1)).toBe(plan);
    expect(orderOf(updatePlan(moved, stops, NOW))).toBe("a c b");
  });

  test("adds a new visit at the end, and a dangerous one at the top", () => {
    const moved = moveStop(plan, "c", -1);
    const more = [...stops, stop("new", 0), danger("high", 9)];
    expect(orderOf(updatePlan(moved, more, NOW))).toBe("high a c b new");
  });

  test("a new dangerous visit stays below one that was started", () => {
    const started = stops.map((entry) =>
      entry.key === "b" ? { ...entry, isStarted: true } : entry,
    );
    const more = [...started, danger("high", 9), danger("risk", 8)];
    expect(orderOf(updatePlan(plan, more, NOW))).toBe("a b high risk c");
  });

  test("a new late visit stays below the dangerous ones", () => {
    const first = [danger("high", 9), ...stops];
    const known = createPlan(first, HERE, NOW);
    const more = [...first, late("late", 1), danger("risk", 8)];
    const { order } = updatePlan(known, more, NOW);
    expect(order.slice(0, 3)).toEqual(["risk", "high", "late"]);
  });

  test("a finished visit leaves it", () => {
    expect(orderOf(updatePlan(plan, [stops[0], stops[2]], NOW))).toBe("a c");
  });

  test("starts again the next day, with what was skipped", () => {
    const skipped = skipStop(moveStop(plan, "c", -1), "a");
    expect(skipped.skipped).toEqual(["a"]);
    const next = updatePlan(skipped, stops, NEXT_DAY);
    expect(next).toMatchObject({
      day: "2027-01-21",
      skipped: [],
      isChanged: false,
    });
    expect(next.order).toHaveLength(3);
  });
});

describe("a skipped visit", () => {
  const stops = [danger("high", 5, { isWaitingLong: true }), stop("a", 1)];
  const plan = skipStop(createPlan(stops, HERE, NOW), "high");

  test("keeps its label and its wait", () => {
    const { route, skipped } = readRoute(updatePlan(plan, stops, NOW), stops);
    expect(keys(route)).toBe("a");
    expect(skipped).toEqual([stops[0]]);
    expect(urgencyText(skipped[0])).toBe("High priority");
    expect(skipped[0].waitingSince).toBe(stops[0].waitingSince);
  });

  test("stays skipped when a new order is suggested, until it is put back", () => {
    const again = createPlan(stops, HERE, NOW, plan.skipped);
    expect(orderOf(again)).toBe("a");
    expect(again.skipped).toEqual(["high"]);
    const back = unskipStop(again, stops, "high", NOW);
    expect(orderOf(back)).toBe("high a");
    expect(back.skipped).toEqual([]);
  });
});

describe("the lists of the server", () => {
  const issue = {
    id: 12,
    reference: "SMKC-000012",
    status: "IN_PROGRESS" as const,
    description: "Deep pothole",
    voice: null,
    latitude: 16.8524,
    longitude: 74.5815,
    photoUrl: "/p",
    thumbnailUrl: "/t",
    createdAt: NOW.toISOString(),
    isWaitingLong: false,
    otherStartedAt: null,
  };
  const visit = {
    ...issue,
    priority: "NORMAL" as const,
    priorityName: "Normal",
    deadline: "2027-01-25",
    remainingDays: 3,
    isPaused: true,
    isOverdue: false,
    submissionId: 7,
    submittedAt: NOW.toISOString(),
    waitingFor: "VISIT" as const,
    waitingSince: NOW.toISOString(),
    revisitReason: null,
    revisitId: null,
    ownVisit: "NONE" as const,
  };
  const check = {
    ...issue,
    siteCheckId: 4,
    reason: "High risk, but the photo is poor",
    note: null,
    requestedAt: NOW.toISOString(),
    isHighRisk: true,
    hasOwnVisit: false,
  };
  const recheck = {
    ...issue,
    priority: "HIGH" as const,
    priorityName: "High",
    reinspectionId: 5,
    reason: "Please look again",
    waitingSince: NOW.toISOString(),
    hasOwnVisit: true,
  };
  const lists = { visits: [visit], siteChecks: [check], rechecks: [recheck] };

  test("become one list, with the place of the report", () => {
    const stops = readStops(lists, NOW);
    expect(
      stops.map(({ key, level, path, isStarted }) => [
        key,
        level,
        path,
        isStarted,
      ]),
    ).toEqual([
      ["REPAIR-7-0", "NORMAL", "/visits/12", false],
      ["REPORT-4", "DANGER", "/site-checks/4", false],
      ["DISPUTE-5", "DANGER", "/rechecks/5", true],
    ]);
    for (const { latitude, longitude } of stops) {
      expect([latitude, longitude]).toEqual([16.8524, 74.5815]);
    }
  });

  test("a repair that waits for the Admin is no visit any more", () => {
    const visits = [{ ...visit, waitingFor: "DECISION" as const }];
    expect(readStops({ ...lists, visits }, NOW)).toHaveLength(2);
  });

  test("the start of another Officer counts only today, also in a saved list", () => {
    const visits = [{ ...visit, otherStartedAt: NOW.toISOString() }];
    const startOn = (now: Date) =>
      readStops({ ...lists, visits }, now)[0].otherStartedAt;
    expect(startOn(NOW)).toBe(NOW.toISOString());
    expect(startOn(NEXT_DAY)).toBeNull();
  });

  test("work that waits on the phone counts at once", () => {
    const item = (action: object, refusal?: object) =>
      ({ action, photos: [], refusal }) as unknown as QueuedItem;
    const photo = { type: "SITE_PHOTO", submissionId: 7, revisitId: null };
    const finding = { type: "CHECK_FINDING", siteCheckId: 4, finding: {} };
    const stops = readStops(lists, NOW);

    const { open, finished } = withQueuedWork(stops, [
      item(photo),
      item(finding),
    ]);
    expect(open.map(({ isStarted }) => isStarted)).toEqual([true, true]);
    expect(keys(finished)).toBe("REPORT-4");

    const refused = withQueuedWork(stops, [item(finding, { message: "" })]);
    expect(refused.finished).toEqual([]);
  });
});

describe("the place of the phone", () => {
  const phone = jest.mocked(Location);
  const limits = { maxAgeMinutes: 10, maxErrorM: 500 };
  const at = (minutesAgo: number, accuracy: number | null) =>
    ({
      coords: { ...HERE, accuracy },
      timestamp: Date.now() - minutesAgo * 60_000,
    }) as Location.LocationObject;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetAllMocks();
    phone.requestForegroundPermissionsAsync.mockResolvedValue({
      granted: true,
    } as Location.LocationPermissionResponse);
  });
  afterEach(() => jest.useRealTimers());

  test.each([
    ["a good last place", at(5, 20), null, HERE],
    ["a new place instead of an old one", at(60, 20), at(0, 20), HERE],
    ["nothing when the place is old", at(60, 20), at(11, 20), undefined],
    ["nothing when it is inaccurate", null, at(0, 501), undefined],
    ["nothing when the accuracy is not known", null, at(0, null), undefined],
  ])("gives %s", async (_name, last, current, expected) => {
    phone.getLastKnownPositionAsync.mockResolvedValue(last);
    phone.getCurrentPositionAsync.mockResolvedValue(current!);
    expect(await findRouteStart(limits)).toEqual(expected);
  });

  test("gives nothing when location is off or not allowed", async () => {
    phone.getLastKnownPositionAsync.mockRejectedValue(new Error("off"));
    expect(await findRouteStart(limits)).toBeUndefined();
    phone.requestForegroundPermissionsAsync.mockResolvedValue({
      granted: false,
    } as Location.LocationPermissionResponse);
    expect(await findRouteStart(limits)).toBeUndefined();
  });
});

describe("on the phone", () => {
  const session = (id: number): Session => ({
    user: { id, role: "OFFICER", fullName: "Test", phone: "9876543210" },
    accessToken: "a",
    refreshToken: "r",
  });
  const plan = createPlan([stop("a", 1)], HERE, NOW);

  test("the plan has no place of the Officer", () => {
    expect(JSON.stringify(plan)).not.toMatch(/latitude|longitude|16\.85/);
  });

  test("it belongs to one Officer and is deleted when signing out", async () => {
    await saveSession(session(1));
    await saveCopy("route", plan);
    expect((await readCopy("route"))?.data).toEqual(plan);

    await saveSession(session(2));
    expect(await readCopy("route")).toBeUndefined();

    await saveSession(session(1));
    await clearSession();
    await saveSession(session(1));
    expect(await readCopy("route")).toBeUndefined();
  });
});
