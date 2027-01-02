import type { Connection } from "oracledb";
import type { Config } from "../config";
import {
  findAllOpenAssignments,
  findReassignedJobs,
  type Assignment,
} from "../db/assignments";
import { findContractors } from "../db/contractors";
import { withConnection } from "../db/pool";
import { findApprovedJobs } from "../db/trackRecords";
import { isOverdueNow, isPastDeadline } from "../domain/deadlineClock";
import {
  countFigures,
  isPartly,
  judgeRepair,
  returnsOf,
  type ApprovedJob,
  type Return,
  type TrackRecordFacts,
} from "../domain/trackRecord";
import { issueReference } from "../issues/views";

export type RecordSettings = Pick<Config, "trackRecord" | "reports">;

function startOf(now: Date, months: number): Date {
  const since = new Date(now);
  since.setUTCMonth(since.getUTCMonth() - months);
  return since;
}

const deadlineOf = ({ events }: Assignment) => events.at(-1)!.deadline;

async function findFacts(
  connection: Connection,
  { trackRecord }: RecordSettings,
  now: Date,
  contractorId?: number,
): Promise<(id: number) => TrackRecordFacts> {
  const since = startOf(now, trackRecord.months);
  const approved = await findApprovedJobs(connection, { contractorId, since });
  const open = await findAllOpenAssignments(connection);
  const ended = await findReassignedJobs(connection, since);
  return (id) => ({
    approved: approved.get(id) ?? [],
    open: open
      .filter(({ contractor }) => contractor.id === id)
      .map((job) => ({
        issueId: job.issueId,
        deadline: deadlineOf(job),
        isOverdue: isOverdueNow(job.events, now),
      })),
    // A pause before the deadline stops it from passing.
    lost: ended
      .filter(
        ({ contractor, events, endedAt }) =>
          contractor.id === id && isPastDeadline(events, endedAt!),
      )
      .map((job) => ({
        issueId: job.issueId,
        deadline: deadlineOf(job),
        endedAt: job.endedAt!,
        reason: job.endReason!,
      })),
  });
}

const figuresOf = (
  facts: TrackRecordFacts,
  { reports, trackRecord }: RecordSettings,
  now: Date,
) => countFigures(facts, reports.recurrence.windowDays, trackRecord, now);

// For the choice of a contractor. No order and no score is made from it.
export function recordFigures(settings: RecordSettings, now = new Date()) {
  return withConnection(async (connection) => {
    const factsOf = await findFacts(connection, settings, now);
    return (contractorId: number) =>
      figuresOf(factsOf(contractorId), settings, now);
  });
}

// The figures with the jobs behind them. The contractor gets only their own old
// jobs: nothing about a new report, a citizen, the staff or another contractor.
export function trackRecordView(
  contractorId: number,
  settings: RecordSettings,
  viewer: "STAFF" | "CONTRACTOR",
  now = new Date(),
) {
  return withConnection(async (connection) => {
    const contractor = (await findContractors()).find(
      ({ id }) => id === contractorId,
    );
    if (!contractor) {
      return undefined;
    }
    const factsOf = await findFacts(connection, settings, now, contractorId);
    const facts = factsOf(contractorId);
    const { windowDays } = settings.reports.recurrence;
    const isStaff = viewer === "STAFF";
    const jobOf = ({ issueId }: { issueId: number }) => ({
      reference: issueReference(issueId),
      ...(isStaff && { issueId }),
    });
    const returnView = ({ about, at, cause, reason }: Return) => ({
      type: about.type,
      cause,
      reason,
      ...(isStaff && {
        at,
        // What an Admin corrects.
        aboutId: about.type === "RECURRENCE" ? about.issueId : about.id,
        newReference:
          about.type === "RECURRENCE" ? issueReference(about.issueId) : null,
      }),
    });
    const approvedView = (job: ApprovedJob) => ({
      ...jobOf(job),
      approvedAt: job.approvedAt,
      completedAt: job.completedAt,
      deadline: job.deadline,
      isOnTime: job.isOnTime,
      isExtended: job.isExtended,
      rejections: job.rejections.map((rejection) => ({
        isPartlyRepaired: isPartly(rejection),
        reason: rejection.reason,
        at: rejection.at,
      })),
      outcome: judgeRepair(job, windowDays, now),
      returns: returnsOf(job).map(returnView),
    });
    return {
      contractor: { id: contractor.id, companyName: contractor.companyName },
      months: settings.trackRecord.months,
      minCases: settings.trackRecord.minCases,
      recurrenceDays: windowDays,
      figures: figuresOf(facts, settings, now),
      approved: facts.approved.map(approvedView),
      open: facts.open.map(({ deadline, isOverdue, ...job }) => ({
        ...jobOf(job),
        deadline,
        isOverdue,
      })),
      takenAwayLate: facts.lost.map(
        ({ deadline, endedAt, reason, ...job }) => ({
          ...jobOf(job),
          deadline,
          endedAt,
          reason,
        }),
      ),
    };
  });
}
