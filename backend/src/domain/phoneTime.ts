import { dayInCity, type Day } from "./workingDays";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export interface PhoneTimeConfig {
  // How wrong the clock of a phone may be.
  clockLimitMinutes: number;
  // How old something may be when it arrives.
  ageLimitHours: number;
}

export interface PhoneTimes {
  // When it happened, by the clock of the phone.
  at: Date;
  // What that clock said when it was sent.
  deviceTime?: Date | null;
  receivedAt: Date;
}

// Without the clock of the phone there is nothing to correct.
export function correctedTime({ at, deviceTime, receivedAt }: PhoneTimes) {
  const difference = deviceTime
    ? receivedAt.getTime() - deviceTime.getTime()
    : 0;
  return new Date(at.getTime() + difference);
}

// Why a person should look at these times, or null. The times are kept as the
// phone sent them.
export function findTimeProblem(
  times: PhoneTimes,
  { clockLimitMinutes, ageLimitHours }: PhoneTimeConfig,
): string | null {
  const { deviceTime, receivedAt } = times;
  const limit = clockLimitMinutes * MINUTE_MS;
  const ahead = deviceTime ? deviceTime.getTime() - receivedAt.getTime() : 0;
  if (Math.abs(ahead) > limit) {
    return `The phone's clock was ${duration(Math.abs(ahead))} ${ahead > 0 ? "ahead" : "behind"}`;
  }
  const age = receivedAt.getTime() - correctedTime(times).getTime();
  if (age < -limit) {
    return "The time lies in the future, so the phone's clock was changed";
  }
  return age > ageLimitHours * HOUR_MS
    ? `It arrived ${duration(age)} after it was made`
    : null;
}

// The day a progress photo counts for. It cannot be before the work started or
// in the future.
export function progressDay(
  takenAt: Date,
  startedAt: Date,
  receivedAt: Date,
): Day {
  const taken = dayInCity(takenAt);
  const first = dayInCity(startedAt);
  const last = dayInCity(receivedAt);
  if (taken < first) {
    return first;
  }
  return taken > last ? last : taken;
}

function duration(ms: number): string {
  const [count, unit] =
    ms < 2 * HOUR_MS
      ? [Math.round(ms / MINUTE_MS), "minutes"]
      : ms < 2 * DAY_MS
        ? [Math.round(ms / HOUR_MS), "hours"]
        : [Math.round(ms / DAY_MS), "days"];
  return `${count} ${unit}`;
}
