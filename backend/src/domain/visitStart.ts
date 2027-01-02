import { dayInCity } from "./workingDays";

interface StartedVisit {
  officerId: number;
  startedAt: Date;
  finishedAt: Date | null;
}

// When another Officer last started a visit today that has no finding yet. It
// blocks nobody. A visit that was given up is forgotten at the end of the day.
export function otherStart(
  visits: StartedVisit[],
  officerId: number,
  now: Date,
): Date | null {
  return visits
    .filter(
      (visit) =>
        visit.officerId !== officerId &&
        !visit.finishedAt &&
        dayInCity(visit.startedAt) === dayInCity(now),
    )
    .reduce<Date | null>(
      (latest, { startedAt }) =>
        latest && latest > startedAt ? latest : startedAt,
      null,
    );
}
