import type { Priority } from "./priority";
import { readClock, type DeadlineEvent } from "./deadlineClock";
import {
  countWorkingDays,
  dayInCity,
  isWorkingDay,
  type Day,
  type WorkCalendar,
} from "./workingDays";

// A job takes more than one day if its deadline is more than one working day
// after the start, or if it is still open after the first working day that
// followed the start.
export function isMultiDay(
  startedOn: Day,
  deadline: Day,
  day: Day,
  priority: Priority,
  calendar: WorkCalendar,
): boolean {
  const latest = deadline > day ? deadline : day;
  return countWorkingDays(startedOn, latest, priority, calendar) > 1;
}

// Whether the contractor had to send a photo on this day, seen from the time of
// the check in the evening.
export function needsPhotoOn(
  day: Day,
  checkedAt: Date,
  job: { startedAt: Date; events: DeadlineEvent[] },
  priority: Priority,
  calendar: WorkCalendar,
): boolean {
  const startedOn = dayInCity(job.startedAt);
  const { deadline, isPaused } = readClock(
    job.events,
    checkedAt,
    priority,
    calendar,
  );
  return (
    startedOn < day &&
    !isPaused &&
    isWorkingDay(day, priority, calendar) &&
    isMultiDay(startedOn, deadline, day, priority, calendar)
  );
}
