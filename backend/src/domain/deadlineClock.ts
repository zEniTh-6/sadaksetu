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

export interface DeadlineEvent {
  type: DeadlineEventType;
  at: Date;
  // The deadline after this event. It lasts until the end of the day.
  deadline: Day;
  reason: string | null;
}

export interface ClockReading {
  deadline: Day;
  isPaused: boolean;
  // Working days left after today. While the clock is paused, after the day of
  // the pause. Negative if the deadline has passed.
  remainingDays: number;
  isOverdue: boolean;
}

// The events are in the order in which they happened, the first one is STARTED.
export function readClock(
  events: DeadlineEvent[],
  time: Date,
  priority: Priority,
  calendar: WorkCalendar,
): ClockReading {
  const last = events.findLast((event) => event.at <= time) ?? events[0];
  const isPaused = last.type === "PAUSED";
  const day = dayInCity(isPaused ? last.at : time);
  return {
    deadline: last.deadline,
    isPaused,
    remainingDays: countWorkingDays(day, last.deadline, priority, calendar),
    isOverdue: day > last.deadline,
  };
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
