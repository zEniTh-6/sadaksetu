import {
  countWorkingDays,
  isWorkingDay,
  dayInCity,
  type Day,
  type WorkCalendar,
} from "./workingDays";

// A limit on road work, such as the monsoon, does not stop a visit, a decision
// or a reminder.
export function officeCalendar(calendar: WorkCalendar): WorkCalendar {
  return {
    ...calendar,
    periods: calendar.periods.filter(({ type }) => type === "HOLIDAY"),
  };
}

// The priority makes no difference without restricted periods.
function officeDays(after: Day, until: Day, calendar: WorkCalendar): number {
  return countWorkingDays(after, until, "NORMAL", officeCalendar(calendar));
}

export function isWaitTooLong(
  since: Date,
  now: Date,
  limitDays: number,
  calendar: WorkCalendar,
): boolean {
  return officeDays(dayInCity(since), dayInCity(now), calendar) > limitDays;
}

// The first alert about each thing is a message of its own. After that, one
// reminder sums up everything that is late for a person. Null stands for
// something that only the reminder tells.
export function isReminderDue(
  firstAlerts: (Date | null)[],
  lastReminder: Date | null,
  now: Date,
  repeatDays: number,
  calendar: WorkCalendar,
): boolean {
  const today = dayInCity(now);
  if (!isWorkingDay(today, "NORMAL", officeCalendar(calendar))) {
    return false;
  }
  return firstAlerts.some((alertedAt) => {
    const last =
      lastReminder && (!alertedAt || lastReminder > alertedAt)
        ? lastReminder
        : alertedAt;
    return !last || officeDays(dayInCity(last), today, calendar) >= repeatDays;
  });
}
