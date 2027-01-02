import type { Connection } from "oracledb";
import type { Config } from "../config";
import { findAllOpenAssignments, type Assignment } from "../db/assignments";
import { findEscalations } from "../db/issueFlags";
import { findIssuesByIds, type Issue } from "../db/issues";
import { findStaff, type User } from "../db/users";
import {
  findWaitingSubmissions,
  type SubmissionToDecide,
} from "../db/evidence";
import { isStartedLate, lateArrival, readClock } from "../domain/deadlineClock";
import type { WorkCalendar } from "../domain/workingDays";
import { issueSummary } from "../issues/views";
import { loadCalendar } from "../officer/assignments";

export type JobSettings = Pick<Config, "deadlines" | "priority">;

export type OpenJob = ReturnType<typeof jobView>;

// The lists behind the numbers on the overview. The numbers are counted with
// the same conditions.
export const JOB_LISTS = {
  OPEN: () => true,
  NOT_STARTED: (job: OpenJob) => !job.startedAt,
  OVERDUE: (job: OpenJob) => job.isOverdue && !job.isPaused,
  OVERDUE_PAUSED: (job: OpenJob) => job.isOverdue && job.isPaused,
  SUBMITTED: (job: OpenJob) => job.pausedBy.includes("SUBMISSION"),
  NO_OFFICER: (job: OpenJob) => !job.officer.isActive,
};
export type JobList = keyof typeof JOB_LISTS;

// Every open job, earliest deadline first.
export async function findOpenJobs(
  connection: Connection,
  settings: JobSettings,
): Promise<OpenJob[]> {
  const jobs = await findAllOpenAssignments(connection);
  const issues = await findIssuesByIds(
    connection,
    jobs.map(({ issueId }) => issueId),
  );
  const staff = await findStaff(connection);
  const escalations = await findEscalations(connection);
  const calendar = await loadCalendar(connection, settings.deadlines);
  const waiting = await findWaitingSubmissions(connection);
  return jobs
    .map((job) =>
      jobView(job, issues.get(job.issueId)!, {
        officer: staff.get(job.officerId)!,
        escalatedAt: escalations.get(job.id) ?? null,
        waiting: waiting.find(({ assignmentId }) => assignmentId === job.id),
        calendar,
        names: settings.priority.names,
      }),
    )
    .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.id - b.id);
}

export function jobView(
  job: Assignment,
  issue: Issue,
  {
    officer,
    escalatedAt,
    waiting,
    calendar,
    names,
  }: {
    officer: User;
    escalatedAt: Date | null;
    // The repair that waits for SMKC, if there is one.
    waiting: SubmissionToDecide | undefined;
    calendar: WorkCalendar;
    names: JobSettings["priority"]["names"];
  },
) {
  return {
    ...issueSummary(issue),
    priorityName: names[issue.priority!],
    jobId: job.id,
    contractor: {
      id: job.contractor.id,
      companyName: job.contractor.companyName,
    },
    officer: officerView(officer),
    ...readClock(job.events, new Date(), issue.priority!, calendar),
    isStartedLate: isStartedLate(job.startedAt, job.events),
    startedAt: job.startedAt,
    phoneStartedAt: job.phoneStartedAt,
    lateArrival: waiting ? lateArrival(job.events, waiting) : null,
    escalatedAt,
  };
}

// Someone who became an Admin cannot do the work of an Officer anymore.
function officerView({ id, fullName, role, isActive }: User) {
  return { id, fullName, isActive: isActive && role === "OFFICER" };
}
