import { HttpError } from "../errors";

export const FINDINGS = [
  "REPAIRED",
  "PARTLY_REPAIRED",
  "NOT_REPAIRED",
] as const;
export type Finding = (typeof FINDINGS)[number];

// What counts of a visit for the decision about a repair.
export interface VisitFacts {
  id: number;
  // Null until the Officer has saved the finding.
  finding: Finding | null;
  finishedAt: Date | null;
  isFarAway: boolean;
  isLocationMissing: boolean;
  // Set when an Admin could not decide on this finding.
  revisitAskedAt: Date | null;
  revisitReason: string | null;
  // The visit after which an Admin asked for this one.
  revisitOf: number | null;
}

export interface DecisionFacts {
  // The latest finished visit. A decision names it, so that nobody decides on
  // a finding they have not seen.
  visitId: number | null;
  finding: Finding | null;
  isRevisitAsked: boolean;
  needsApprovalReason: boolean;
}

export interface Waiting {
  waitingFor: "VISIT" | "DECISION";
  waitingSince: Date;
  revisitReason: string | null;
  // The latest request of an Admin for another visit, named by the visit that
  // it came after. New visits name it, so that an older finding never counts.
  revisitId: number | null;
}

function latestFinished<Visit extends VisitFacts>(
  visits: Visit[],
): Visit | undefined {
  return visits
    .filter((visit) => visit.finishedAt)
    .reduce<Visit | undefined>(
      (latest, visit) =>
        latest && latest.finishedAt! > visit.finishedAt! ? latest : visit,
      undefined,
    );
}

// The visits are those for one submission, in the order they were started.
export function readDecision(
  visits: VisitFacts[],
  hasMismatch: boolean,
): DecisionFacts {
  const latest = latestFinished(visits);
  return {
    visitId: latest?.id ?? null,
    finding: latest?.finding ?? null,
    isRevisitAsked: Boolean(latest?.revisitAskedAt),
    needsApprovalReason:
      hasMismatch || Boolean(latest?.isFarAway || latest?.isLocationMissing),
  };
}

// The visits that were finished after an Admin last asked for one.
export function currentVisits<Visit extends VisitFacts>(
  visits: Visit[],
): Visit[] {
  const askedAt = Math.max(
    0,
    ...visits.map(({ revisitAskedAt }) => revisitAskedAt?.getTime() ?? 0),
  );
  return visits.filter(
    ({ finishedAt }) => finishedAt && finishedAt.getTime() > askedAt,
  );
}

// The visit after which an Admin last asked for another one.
export function latestRequest(visits: VisitFacts[]): number | null {
  return (
    visits.reduce<VisitFacts | null>(
      (latest, visit) =>
        visit.revisitAskedAt &&
        !(latest && latest.revisitAskedAt! > visit.revisitAskedAt)
          ? visit
          : latest,
      null,
    )?.id ?? null
  );
}

// A second visit before the decision does not start the wait of the Admin
// again.
export function readWaiting(submittedAt: Date, visits: VisitFacts[]): Waiting {
  const latest = latestFinished(visits);
  if (!latest || latest.revisitAskedAt) {
    return {
      waitingFor: "VISIT",
      waitingSince: latest?.revisitAskedAt ?? submittedAt,
      revisitReason: latest?.revisitReason ?? null,
      revisitId: latestRequest(visits),
    };
  }
  const times = currentVisits(visits).map((visit) => visit.finishedAt!);
  return {
    waitingFor: "DECISION",
    waitingSince: times.reduce((a, b) => (a < b ? a : b)),
    revisitReason: null,
    revisitId: latestRequest(visits),
  };
}

// Returns the visit that the decision is about.
export function checkDecision<Visit extends VisitFacts>(
  visits: Visit[],
  visitId: number,
): Visit {
  const latest = latestFinished(visits);
  if (!latest) {
    throw new HttpError(
      409,
      "No Officer has finished a visit for this repair.",
    );
  }
  if (latest.id !== visitId) {
    throw new HttpError(
      409,
      "There is a newer finding for this repair. Load it again before you decide.",
    );
  }
  if (latest.revisitAskedAt) {
    throw new HttpError(
      409,
      "Another visit was asked for. Decide when it is finished.",
    );
  }
  return latest;
}

export function checkApproval(
  visits: VisitFacts[],
  hasMismatch: boolean,
  reason: string | undefined,
): void {
  const { finding, needsApprovalReason } = readDecision(visits, hasMismatch);
  if (finding !== "REPAIRED") {
    throw new HttpError(
      409,
      "The latest visit did not find this repaired, so it cannot be approved.",
    );
  }
  if (needsApprovalReason && !reason?.trim()) {
    throw new HttpError(
      400,
      hasMismatch
        ? "An earlier visit did not find this repair. Give a reason for the approval."
        : "A site photo was taken far away or without a location. Give a reason for the approval.",
    );
  }
}

export function differsFromEarlier(
  finding: Finding,
  visits: VisitFacts[],
): boolean {
  return visits.some((visit) => visit.finding && visit.finding !== finding);
}
