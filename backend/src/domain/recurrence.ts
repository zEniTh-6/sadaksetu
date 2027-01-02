import { distanceM, type Location } from "./geo";

export interface RecurrenceConfig {
  radiusM: number;
  windowDays: number;
}

export interface ApprovedRepairNear extends Location {
  issueId: number;
  // An issue is resolved at the moment its repair is approved.
  approvedAt: Date;
  contractor: string;
  // Not reopened or closed since.
  isResolved: boolean;
}

export interface EarlierRepair {
  issueId: number;
  resolvedAt: Date;
  contractor: string;
  distanceM: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

interface NewReport extends Location {
  id: number;
  createdAt: Date;
}

// The repairs of other issues that were approved before the report was sent, the
// latest first.
export function repairsBefore(
  report: NewReport,
  repairs: ApprovedRepairNear[],
  { radiusM }: RecurrenceConfig,
): (EarlierRepair & { isResolved: boolean })[] {
  return repairs
    .map(({ issueId, approvedAt, contractor, isResolved, ...place }) => ({
      issueId,
      resolvedAt: approvedAt,
      contractor,
      isResolved,
      distanceM: distanceM(report, place),
    }))
    .filter(
      (repair) =>
        repair.issueId !== report.id &&
        repair.resolvedAt <= report.createdAt &&
        repair.distanceM <= radiusM,
    )
    .sort((a, b) => b.resolvedAt.getTime() - a.resolvedAt.getTime());
}

export function findRecurrence(
  report: NewReport,
  repairs: ApprovedRepairNear[],
  config: RecurrenceConfig,
): EarlierRepair | undefined {
  const earliest = report.createdAt.getTime() - config.windowDays * DAY_MS;
  return repairsBefore(report, repairs, config).find(
    (repair) => repair.isResolved && repair.resolvedAt.getTime() >= earliest,
  );
}
