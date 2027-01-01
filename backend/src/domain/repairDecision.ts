import { HttpError } from "../errors";

export const FINDINGS = [
  "REPAIRED",
  "PARTLY_REPAIRED",
  "NOT_REPAIRED",
] as const;
export type Finding = (typeof FINDINGS)[number];

// What counts of a visit for the decision about a repair.
export interface VisitFacts {
  officerId: number;
  // Null until the Officer has saved the finding.
  finding: Finding | null;
  finishedAt: Date | null;
  isFarAway: boolean;
  isLocationMissing: boolean;
}

export interface DecisionFacts {
  hasOwnVisit: boolean;
  latestFinding: Finding | null;
  // The place of a photo is not certain, so an approval has to say why it is
  // trusted.
  needsApprovalReason: boolean;
}

// The visits are those for one submission, in the order they were started.
export function readDecision(
  officerId: number,
  visits: VisitFacts[],
): DecisionFacts {
  const own = latestFinished(
    visits.filter((visit) => visit.officerId === officerId),
  );
  const latest = latestFinished(visits);
  return {
    hasOwnVisit: own !== undefined,
    latestFinding: latest?.finding ?? null,
    needsApprovalReason: [own, latest].some(
      (visit) => visit && (visit.isFarAway || visit.isLocationMissing),
    ),
  };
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

export function checkRejection(officerId: number, visits: VisitFacts[]): void {
  requireOwnVisit(readDecision(officerId, visits));
}

export function checkApproval(
  officerId: number,
  visits: VisitFacts[],
  reason: string | undefined,
): void {
  const facts = readDecision(officerId, visits);
  requireOwnVisit(facts);
  if (facts.latestFinding !== "REPAIRED") {
    throw new HttpError(
      409,
      "The latest visit did not find this repaired. Reject the repair or visit the place again.",
    );
  }
  if (facts.needsApprovalReason && !reason?.trim()) {
    throw new HttpError(
      400,
      "A site photo was taken far away or without a location. Give a reason for the approval.",
    );
  }
}

function requireOwnVisit({ hasOwnVisit }: DecisionFacts): void {
  if (!hasOwnVisit) {
    throw new HttpError(
      409,
      "Visit the place first: take a site photo and save what you found.",
    );
  }
}

export function differsFromEarlier(
  finding: Finding,
  visits: VisitFacts[],
): boolean {
  return visits.some((visit) => visit.finding && visit.finding !== finding);
}
