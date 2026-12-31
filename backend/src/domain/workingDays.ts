import type { Priority } from "./priority";

// A date without a time, as YYYY-MM-DD. These compare correctly as text.
export type Day = string;

export const WEEKDAYS = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export interface CalendarPeriod {
  id: number;
  name: string;
  // HOLIDAY counts for every job. RESTRICTED is a time without road work, such
  // as the monsoon.
  type: "HOLIDAY" | "RESTRICTED";
  firstDay: Day;
  lastDay: Day;
  // Only for RESTRICTED: whether it also delays jobs with the priority HIGH.
  appliesToHigh: boolean;
}

export interface WorkCalendar {
  weeklyDaysOff: Weekday[];
  periods: CalendarPeriod[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const LONGEST_SEARCH_DAYS = 3 * 366;

const cityDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function dayInCity(time: Date): Day {
  return cityDate.format(time);
}

export function nextDay(day: Day): Day {
  return new Date(Date.parse(day) + DAY_MS).toISOString().slice(0, 10);
}

export function previousDay(day: Day): Day {
  return new Date(Date.parse(day) - DAY_MS).toISOString().slice(0, 10);
}

// India has no daylight saving time.
export function timeInCity(day: Day, hour: number): Date {
  return new Date(`${day}T${String(hour).padStart(2, "0")}:00:00+05:30`);
}

export function isInPeriod(day: Day, period: CalendarPeriod): boolean {
  return period.firstDay <= day && day <= period.lastDay;
}

function periodsWithoutWork(
  day: Day,
  priority: Priority,
  calendar: WorkCalendar,
): CalendarPeriod[] {
  return calendar.periods.filter(
    (period) =>
      isInPeriod(day, period) &&
      (period.type === "HOLIDAY" ||
        priority !== "HIGH" ||
        period.appliesToHigh),
  );
}

function isDayOff(day: Day, calendar: WorkCalendar): boolean {
  return calendar.weeklyDaysOff.includes(WEEKDAYS[new Date(day).getUTCDay()]);
}

export function isWorkingDay(
  day: Day,
  priority: Priority,
  calendar: WorkCalendar,
): boolean {
  return (
    !isDayOff(day, calendar) &&
    periodsWithoutWork(day, priority, calendar).length === 0
  );
}

// The first day does not count. Returns null if the calendar leaves too few
// working days in the next three years.
export function addWorkingDays(
  from: Day,
  count: number,
  priority: Priority,
  calendar: WorkCalendar,
): { day: Day; skipped: CalendarPeriod[] } | null {
  const skipped = new Set<CalendarPeriod>();
  let day = from;
  let left = count;
  for (let searched = 0; left > 0; searched++) {
    if (searched === LONGEST_SEARCH_DAYS) {
      return null;
    }
    day = nextDay(day);
    const periods = periodsWithoutWork(day, priority, calendar);
    if (periods.length === 0 && !isDayOff(day, calendar)) {
      left--;
    }
    periods.forEach((period) => skipped.add(period));
  }
  return { day, skipped: [...skipped] };
}

// The working days after the first day, up to and including the last. Negative
// if the last day is before the first.
export function countWorkingDays(
  after: Day,
  until: Day,
  priority: Priority,
  calendar: WorkCalendar,
): number {
  if (until < after) {
    return -countWorkingDays(until, after, priority, calendar);
  }
  let count = 0;
  for (let day = after; day < until;) {
    day = nextDay(day);
    if (isWorkingDay(day, priority, calendar)) {
      count++;
    }
  }
  return count;
}
