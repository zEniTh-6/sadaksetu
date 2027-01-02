import type { Priority } from "./priority";
import {
  addWorkingDays,
  countWorkingDays,
  dayInCity,
  type Day,
  type WorkCalendar,
} from "./workingDays";

export type DeadlineEventType =
  "STARTED" | "PAUSED" | "RESUMED" | "EXTENDED" | "SHORTENED";

// A repair submission that waits for the Officer pauses the clock, and so can an
// Officer. Both can be true at the same time.
export type PauseCause = "OFFICER" | "SUBMISSION";

export interface DeadlineEvent {
  type: DeadlineEventType;
  at: Date;
  // The deadline after this event. It lasts until the end of the day.
  deadline: Day;
  reason: string | null;
  // Only for PAUSED and RESUMED.
  pauseCause: PauseCause | null;
}

export interface ClockReading {
  deadline: Day;
  isPaused: boolean;
  pausedBy: PauseCause[];
  // Working days left after today. While the clock is paused, after the day of
  // the pause. Negative if the deadline has passed.
  remainingDays: number;
  isOverdue: boolean;
}

interface Pause {
  since: Date;
  causes: PauseCause[];
}

// The clock runs again when the last cause has ended.
export function currentPause(events: DeadlineEvent[]): Pause | null {
  let causes: PauseCause[] = [];
  let since: Date | undefined;
  for (const { type, at, pauseCause } of events) {
    if (type === "PAUSED") {
      since = causes.length === 0 ? at : since;
      causes = [...causes, pauseCause!];
    } else if (type === "RESUMED") {
      causes = causes.filter((cause) => cause !== pauseCause);
    }
  }
  return since && causes.length > 0 ? { since, causes } : null;
}

// A deadline lasts until the end of its day.
export function isPastDeadline(events: DeadlineEvent[], time: Date): boolean {
  const day = dayInCity(currentPause(events)?.since ?? time);
  return day > events.at(-1)!.deadline;
}

// A repair that was photographed in time and arrived too late. People see both
// times, and the time of arrival counts.
export function lateArrival(
  events: DeadlineEvent[],
  { takenAt, sentAt }: { takenAt: Date | null; sentAt: Date },
): { takenAt: Date; receivedAt: Date; deadline: Day } | null {
  const before = events.filter((event) => event.at < sentAt);
  const { deadline } = before.at(-1) ?? events[0];
  const isLate =
    before.length > 0 &&
    isPastDeadline(before, sentAt) &&
    takenAt !== null &&
    dayInCity(takenAt) <= deadline;
  return isLate ? { takenAt, receivedAt: sentAt, deadline } : null;
}

// Nobody is late while the clock is paused.
export function isOverdueNow(events: DeadlineEvent[], time: Date): boolean {
  return !currentPause(events) && isPastDeadline(events, time);
}

// Compared with the deadline as it is now, so that an extension can make up for
// a late start.
export function isStartedLate(
  startedAt: Date | null,
  events: DeadlineEvent[],
): boolean {
  if (!startedAt) {
    return false;
  }
  const pause = currentPause(events.filter((event) => event.at <= startedAt));
  const day = dayInCity(pause?.since ?? startedAt);
  return day > events.at(-1)!.deadline;
}

// The events are in the order in which they happened, the first one is STARTED.
export function readClock(
  events: DeadlineEvent[],
  time: Date,
  priority: Priority,
  calendar: WorkCalendar,
): ClockReading {
  const past = events.filter((event) => event.at <= time);
  const last = past.at(-1) ?? events[0];
  const pause = currentPause(past);
  const day = dayInCity(pause?.since ?? time);
  return {
    deadline: last.deadline,
    isPaused: pause !== null,
    pausedBy: pause?.causes ?? [],
    remainingDays: countWorkingDays(day, last.deadline, priority, calendar),
    isOverdue: day > last.deadline,
  };
}

// The deadline after one cause of the pause has ended. It stays as it is while
// there is another one.
export function deadlineAfterResume(
  events: DeadlineEvent[],
  cause: PauseCause,
  time: Date,
  priority: Priority,
  calendar: WorkCalendar,
): Day | null {
  const { deadline } = events.at(-1)!;
  const pause = currentPause(events);
  if (!pause || pause.causes.some((other) => other !== cause)) {
    return deadline;
  }
  return deadlineAfterPause(
    deadline,
    dayInCity(pause.since),
    dayInCity(time),
    priority,
    calendar,
  );
}

// The deadline moves by the working days of the pause. A job that was in time
// gets at least the next working day, and an overdue job stays as late as it
// was. Returns null if the calendar has no such day.
export function deadlineAfterPause(
  deadline: Day,
  pausedOn: Day,
  resumedOn: Day,
  priority: Priority,
  calendar: WorkCalendar,
): Day | null {
  const pausedDays = countWorkingDays(pausedOn, resumedOn, priority, calendar);
  const moved = addWorkingDays(deadline, pausedDays, priority, calendar);
  if (!moved || pausedOn > deadline) {
    return moved && moved.day;
  }
  const next = addWorkingDays(resumedOn, 1, priority, calendar);
  return next && (moved.day > next.day ? moved.day : next.day);
}
