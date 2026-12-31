import {
  deadlineAfterPause,
  readClock,
  type DeadlineEvent,
} from "../src/domain/deadlineClock";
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
    remainingDays: 4,
    isOverdue: false,
  });
  expect(read("2027-01-22")).toMatchObject({
    isPaused: true,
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
