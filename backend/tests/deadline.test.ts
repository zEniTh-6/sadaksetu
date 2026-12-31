import {
  deadlineAfterPause,
  deadlineAfterResume,
  readClock,
  type DeadlineEvent,
} from "../src/domain/deadlineClock";
import { isMultiDay, needsPhotoOn } from "../src/domain/dailyProgress";
import {
  addWorkingDays,
  countWorkingDays,
  dayInCity,
  type CalendarPeriod,
  type WorkCalendar,
} from "../src/domain/workingDays";

const republicDay: CalendarPeriod = {
  id: 1,
  name: "Republic Day",
  type: "HOLIDAY",
  firstDay: "2027-01-26",
  lastDay: "2027-01-26",
  appliesToHigh: false,
};
const monsoon: CalendarPeriod = {
  id: 2,
  name: "Monsoon",
  type: "RESTRICTED",
  firstDay: "2027-06-01",
  lastDay: "2027-09-30",
  appliesToHigh: false,
};

function calendar(...periods: CalendarPeriod[]): WorkCalendar {
  return { weeklyDaysOff: ["SUNDAY"], periods };
}

test("the day is the one in the city, not in UTC", () => {
  expect(dayInCity(new Date("2027-01-25T18:29:59Z"))).toBe("2027-01-25");
  expect(dayInCity(new Date("2027-01-25T18:30:00Z"))).toBe("2027-01-26");
});

describe("addWorkingDays", () => {
  test("skips Sundays and holidays, and names the holidays", () => {
    // From Saturday: Sunday 24, Monday 25, holiday 26, Wednesday 27.
    for (const priority of ["HIGH", "NORMAL", "LOW"] as const) {
      expect(
        addWorkingDays("2027-01-23", 2, priority, calendar(republicDay)),
      ).toEqual({ day: "2027-01-27", skipped: [republicDay] });
    }
    expect(addWorkingDays("2027-01-23", 2, "HIGH", calendar())).toEqual({
      day: "2027-01-26",
      skipped: [],
    });
  });

  test("a restricted period delays NORMAL and LOW but not HIGH", () => {
    const from = "2027-05-31";

    for (const priority of ["NORMAL", "LOW"] as const) {
      expect(addWorkingDays(from, 2, priority, calendar(monsoon))).toEqual({
        day: "2027-10-02",
        skipped: [monsoon],
      });
    }
    expect(addWorkingDays(from, 2, "HIGH", calendar(monsoon))).toEqual({
      day: "2027-06-02",
      skipped: [],
    });
    const forAll = { ...monsoon, appliesToHigh: true };
    expect(addWorkingDays(from, 2, "HIGH", calendar(forAll))?.day).toBe(
      "2027-10-02",
    );
  });

  test("gives up when the calendar leaves no working day", () => {
    const always = { ...republicDay, lastDay: "2040-01-01" };

    expect(
      addWorkingDays("2027-01-25", 1, "HIGH", calendar(always)),
    ).toBeNull();
  });
});

test("counts working days in both directions", () => {
  const count = (after: string, until: string) =>
    countWorkingDays(after, until, "LOW", calendar(republicDay));

  expect(count("2027-01-23", "2027-01-28")).toBe(3);
  expect(count("2027-01-28", "2027-01-23")).toBe(-3);
  expect(count("2027-01-23", "2027-01-24")).toBe(0);
  expect(count("2027-01-23", "2027-01-23")).toBe(0);
});

describe("deadlineAfterPause", () => {
  const after = (deadline: string, pausedOn: string, resumedOn: string) =>
    deadlineAfterPause(
      deadline,
      pausedOn,
      resumedOn,
      "NORMAL",
      calendar(republicDay),
    );

  test("moves by the working days of the pause", () => {
    // Paused from Friday 22 to Wednesday 27, which has three working days.
    expect(after("2027-01-29", "2027-01-22", "2027-01-27")).toBe("2027-02-02");
  });

  test("a pause within one day moves nothing", () => {
    expect(after("2027-01-29", "2027-01-27", "2027-01-27")).toBe("2027-01-29");
  });

  test("a job in time gets at least the next working day", () => {
    expect(after("2027-01-22", "2027-01-22", "2027-01-22")).toBe("2027-01-23");
    expect(after("2027-01-25", "2027-01-25", "2027-01-26")).toBe("2027-01-27");
  });

  test("an overdue job stays as late as it was", () => {
    const deadline = after("2027-01-19", "2027-01-21", "2027-01-28")!;

    expect(deadline).toBe("2027-01-25");
    const late = (from: string, day: string) =>
      countWorkingDays(from, day, "NORMAL", calendar(republicDay));
    expect(late("2027-01-19", "2027-01-21")).toBe(2);
    expect(late(deadline, "2027-01-28")).toBe(2);
  });

  test("uses the rule for HIGH in a restricted period", () => {
    const pause = ["2027-06-04", "2027-06-02", "2027-06-04"] as const;

    expect(deadlineAfterPause(...pause, "HIGH", calendar(monsoon))).toBe(
      "2027-06-07",
    );
    expect(deadlineAfterPause(...pause, "LOW", calendar(monsoon))).toBe(
      "2027-10-01",
    );
  });
});

test("the remaining time can be read at any moment", () => {
  const event = (
    type: DeadlineEvent["type"],
    day: string,
    deadline: string,
  ): DeadlineEvent => ({
    type,
    at: new Date(`${day}T06:00:00Z`),
    deadline,
    reason: null,
    pauseCause: type === "PAUSED" || type === "RESUMED" ? "OFFICER" : null,
  });
  const events = [
    event("STARTED", "2027-01-18", "2027-01-22"),
    event("PAUSED", "2027-01-20", "2027-01-22"),
    event("RESUMED", "2027-01-23", "2027-01-27"),
    event("EXTENDED", "2027-01-25", "2027-01-29"),
  ];
  const read = (day: string) =>
    readClock(
      events,
      new Date(`${day}T12:00:00Z`),
      "NORMAL",
      calendar(republicDay),
    );

  expect(read("2027-01-18")).toEqual({
    deadline: "2027-01-22",
    isPaused: false,
    pausedBy: [],
    remainingDays: 4,
    isOverdue: false,
  });
  expect(read("2027-01-22")).toMatchObject({
    isPaused: true,
    pausedBy: ["OFFICER"],
    remainingDays: 2,
  });
  expect(read("2027-01-23")).toMatchObject({
    deadline: "2027-01-27",
    isPaused: false,
    remainingDays: 2,
  });
  expect(read("2027-01-29")).toMatchObject({
    remainingDays: 0,
    isOverdue: false,
  });
  expect(read("2027-01-30")).toMatchObject({
    remainingDays: -1,
    isOverdue: true,
  });
});

describe("two pauses at once", () => {
  const at = (day: string) => new Date(`${day}T06:00:00Z`);
  const event = (
    type: DeadlineEvent["type"],
    day: string,
    pauseCause: DeadlineEvent["pauseCause"] = null,
    deadline = "2027-01-22",
  ): DeadlineEvent => ({
    type,
    at: at(day),
    deadline,
    reason: null,
    pauseCause,
  });
  const events = [
    event("STARTED", "2027-01-18"),
    event("PAUSED", "2027-01-19", "OFFICER"),
    event("PAUSED", "2027-01-20", "SUBMISSION"),
  ];
  const read = (all: DeadlineEvent[], day: string) =>
    readClock(all, at(day), "NORMAL", calendar());
  const resume = (all: DeadlineEvent[], cause: "OFFICER" | "SUBMISSION") =>
    deadlineAfterResume(all, cause, at("2027-01-21"), "NORMAL", calendar());

  test("the time stands still from the first one", () => {
    expect(read(events, "2027-01-21")).toMatchObject({
      isPaused: true,
      pausedBy: ["OFFICER", "SUBMISSION"],
      remainingDays: 3,
    });
  });

  test("a rejected repair does not end the pause of the Officer", () => {
    expect(resume(events, "SUBMISSION")).toBe("2027-01-22");
    const rejected = [...events, event("RESUMED", "2027-01-21", "SUBMISSION")];

    expect(read(rejected, "2027-01-25")).toMatchObject({
      isPaused: true,
      pausedBy: ["OFFICER"],
      remainingDays: 3,
    });
    // From Tuesday 19 to Thursday 21.
    expect(resume(rejected, "OFFICER")).toBe("2027-01-25");
  });

  test("a rejected repair ends its own pause", () => {
    const waiting = [events[0], events[2]];

    expect(resume(waiting, "SUBMISSION")).toBe("2027-01-23");
    expect(
      read(
        [
          ...waiting,
          event("RESUMED", "2027-01-21", "SUBMISSION", "2027-01-23"),
        ],
        "2027-01-21",
      ),
    ).toMatchObject({ isPaused: false, remainingDays: 2 });
  });
});

describe("daily photos", () => {
  // Monday 18 January 2027.
  const multiDay = (deadline: string, day: string) =>
    isMultiDay("2027-01-18", deadline, day, "NORMAL", calendar());

  test("a job is multi-day if its deadline is more than one working day away", () => {
    expect(multiDay("2027-01-19", "2027-01-18")).toBe(false);
    expect(multiDay("2027-01-20", "2027-01-18")).toBe(true);
    expect(
      isMultiDay("2027-01-23", "2027-01-25", "2027-01-23", "LOW", calendar()),
    ).toBe(false);
  });

  test("an overdue job is multi-day after the first working day", () => {
    expect(multiDay("2027-01-10", "2027-01-18")).toBe(false);
    expect(multiDay("2027-01-10", "2027-01-19")).toBe(false);
    expect(multiDay("2027-01-10", "2027-01-20")).toBe(true);
  });

  const needsPhoto = (
    day: string,
    priority: "HIGH" | "LOW" = "LOW",
    periods: CalendarPeriod[] = [],
    more: DeadlineEvent[] = [],
  ) =>
    needsPhotoOn(
      day,
      new Date(`${day}T14:30:00Z`),
      {
        startedAt: new Date("2027-01-18T05:00:00Z"),
        events: [
          {
            type: "STARTED",
            at: new Date("2027-01-17T05:00:00Z"),
            deadline: "2027-01-30",
            reason: null,
            pauseCause: null,
          },
          ...more,
        ],
      },
      priority,
      calendar(...periods),
    );

  test("are not needed on the first day, on days off and during a pause", () => {
    expect(needsPhoto("2027-01-18")).toBe(false);
    expect(needsPhoto("2027-01-19")).toBe(true);
    expect(needsPhoto("2027-01-24")).toBe(false);
    expect(needsPhoto("2027-01-26", "HIGH", [republicDay])).toBe(false);
    const paused: DeadlineEvent = {
      type: "PAUSED",
      at: new Date("2027-01-20T05:00:00Z"),
      deadline: "2027-01-30",
      reason: "Rain",
      pauseCause: "OFFICER",
    };
    expect(needsPhoto("2027-01-19", "LOW", [], [paused])).toBe(true);
    expect(needsPhoto("2027-01-21", "LOW", [], [paused])).toBe(false);
  });

  test("are needed for HIGH in a restricted period that is not for HIGH", () => {
    const closed = { ...monsoon, firstDay: "2027-01-01" };

    expect(needsPhoto("2027-01-20", "HIGH", [closed])).toBe(true);
    expect(needsPhoto("2027-01-20", "LOW", [closed])).toBe(false);
    expect(
      needsPhoto("2027-01-20", "HIGH", [{ ...closed, appliesToHigh: true }]),
    ).toBe(false);
  });
});
