import type { Finding } from "./repairDecision";

export const CAUSES = [
  "POOR_REPAIR",
  "UTILITY_WORK",
  "DRAINAGE",
  "HEAVY_TRAFFIC",
  "DIFFERENT_POTHOLE",
  "NOT_KNOWN",
] as const;
export type Cause = (typeof CAUSES)[number];

export interface TrackRecordConfig {
  // How far back approved repairs count.
  months: number;
  // With fewer cases, a figure says nothing.
  minCases: number;
}

// Why an approved repair came back. The cause is null if nobody recorded it.
export interface Return {
  // The new report, or the dispute after which the issue was reopened.
  about:
    { type: "RECURRENCE"; issueId: number } | { type: "DISPUTE"; id: number };
  at: Date;
  cause: Cause | null;
  reason: string | null;
}

export interface ApprovedJob {
  assignmentId: number;
  issueId: number;
  approvedAt: Date;
  completedAt: Date;
  isOnTime: boolean;
  isExtended: boolean;
  deadline: string;
  rejections: { finding: Finding | null; reason: string; at: Date }[];
  returns: Return[];
}

export interface OpenJobFacts {
  issueId: number;
  deadline: string;
  isOverdue: boolean;
}

// A job that went to someone else after its deadline had passed.
export interface LostJob {
  issueId: number;
  deadline: string;
  endedAt: Date;
  reason: string;
}

export interface TrackRecordFacts {
  approved: ApprovedJob[];
  open: OpenJobFacts[];
  lost: LostJob[];
}

// HELD and POOR are counted against each other. Nobody is blamed for the rest.
export type Outcome = "HELD" | "POOR" | "OTHER" | "UNKNOWN" | "EARLY";

const isUnknown = ({ cause }: Return) =>
  cause === null || cause === "NOT_KNOWN";

// A different pothole nearby says nothing about the repair.
export function returnsOf({ returns }: ApprovedJob): Return[] {
  return returns.filter(
    ({ about, cause }) =>
      about.type === "DISPUTE" || cause !== "DIFFERENT_POTHOLE",
  );
}

// A young repair is not judged, also if it came back already. Otherwise only
// the bad ones of the last months would count.
export function judgeRepair(
  job: ApprovedJob,
  windowDays: number,
  now: Date,
): Outcome {
  if (now.getTime() - job.approvedAt.getTime() < windowDays * DAY_MS) {
    return "EARLY";
  }
  const returns = returnsOf(job);
  if (returns.length === 0) {
    return "HELD";
  }
  if (returns.some(({ cause }) => cause === "POOR_REPAIR")) {
    return "POOR";
  }
  return returns.some(isUnknown) ? "UNKNOWN" : "OTHER";
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Partly repaired was sent back to be finished. Everything else that was not
// accepted counts as not repaired.
export const isPartly = ({ finding }: { finding: Finding | null }) =>
  finding === "PARTLY_REPAIRED";

export function countFigures(
  { approved, open, lost }: TrackRecordFacts,
  windowDays: number,
  { minCases }: TrackRecordConfig,
  now: Date,
) {
  const count = <Item>(items: Item[], belongs: (item: Item) => boolean) =>
    items.filter(belongs).length;
  const outcomes = approved.map((job) => judgeRepair(job, windowDays, now));
  const howMany = (outcome: Outcome) =>
    count(outcomes, (other) => other === outcome);
  const judged = howMany("HELD") + howMany("POOR");
  const upheld = approved.flatMap(({ returns }) =>
    returns.filter(({ about }) => about.type === "DISPUTE"),
  );
  const onTime = approved.filter((job) => job.isOnTime);
  return {
    onTime: {
      isEnough: approved.length >= minCases,
      total: approved.length,
      onTime: onTime.length,
      afterExtension: count(onTime, ({ isExtended }) => isExtended),
    },
    sentBack: {
      isEnough: approved.length >= minCases,
      total: approved.length,
      // Jobs, not attempts. One job can be in both groups.
      jobs: count(approved, ({ rejections }) => rejections.length > 0),
      notRepaired: count(approved, ({ rejections }) =>
        rejections.some((rejection) => !isPartly(rejection)),
      ),
      partlyRepaired: count(approved, ({ rejections }) =>
        rejections.some(isPartly),
      ),
    },
    held: {
      isEnough: judged >= minCases,
      total: judged,
      held: howMany("HELD"),
      otherCause: howMany("OTHER"),
      unknownCause: howMany("UNKNOWN"),
      tooEarly: howMany("EARLY"),
    },
    disputes: {
      isEnough: approved.length >= minCases,
      total: approved.length,
      poorRepair: count(upheld, ({ cause }) => cause === "POOR_REPAIR"),
      otherCause: count(
        upheld,
        (entry) => entry.cause !== "POOR_REPAIR" && !isUnknown(entry),
      ),
      unknownCause: count(upheld, isUnknown),
    },
    openJobs: {
      total: open.length,
      overdue: count(open, ({ isOverdue }) => isOverdue),
    },
    takenAwayLate: lost.length,
  };
}

export type Figures = ReturnType<typeof countFigures>;
