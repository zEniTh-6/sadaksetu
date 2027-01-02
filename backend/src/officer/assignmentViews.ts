import type { Connection } from "oracledb";
import type { DeadlineConfig } from "../config";
import {
  findIssueAssignments,
  findOpenAssignments,
  type Assignment,
} from "../db/assignments";
import type { Issue } from "../db/issues";
import { withConnection } from "../db/pool";
import {
  findEvidence,
  type Evidence,
  type RepairSubmission,
} from "../db/evidence";
import { findPriorityTimes } from "../db/priorityDecisions";
import { findIssueVisits } from "../db/siteInspections";
import { isStartedLate, readClock } from "../domain/deadlineClock";
import { dayInCity, type Day, type WorkCalendar } from "../domain/workingDays";
import { issueSummary } from "../issues/views";
import { defaultDeadline, loadCalendar } from "./assignments";
import { hiddenFrom, hiddenView, photoUrls } from "./hiddenRepairs";

export function assignmentQueueView(issues: Issue[], config: DeadlineConfig) {
  return withConnection(async (connection) => {
    const jobs = await openJobViews(connection, issues, config);
    return issues.map((issue) => ({
      ...issueSummary(issue),
      priority: issue.priority,
      job: jobs.get(issue.id) ?? null,
    }));
  });
}

export function assignmentView(
  issue: Issue,
  officerId: number,
  config: DeadlineConfig,
) {
  return withConnection(async (connection) => {
    const visits = await findIssueVisits(connection, issue.id);
    const isHidden = hiddenFrom(officerId, visits);
    const calendar = await loadCalendar(connection, config);
    const today = dayInCity(new Date());
    const jobs = await openJobViews(connection, [issue], config);
    const assignments = await findIssueAssignments(connection, issue.id);
    const evidence = await findEvidence(connection, issue.id);
    const openJob = jobs.get(issue.id);
    const suggested =
      issue.priority && defaultDeadline(issue.priority, config, calendar);
    return {
      ...issueSummary(issue),
      priority: issue.priority,
      today,
      defaultDeadline: suggested && {
        deadline: suggested.day,
        workingDays: config.workingDays[issue.priority!],
        skipped: suggested.skipped,
      },
      restrictedPeriods: calendar.periods.filter(
        (period) => period.type === "RESTRICTED" && period.lastDay >= today,
      ),
      job: openJob
        ? {
            ...openJob,
            ...evidenceView(issue.id, openJob.id, evidence, isHidden),
          }
        : null,
      earlierJobs: assignments
        .filter((assignment) => assignment.endedAt)
        .map((assignment) => ({
          ...jobSummary(assignment),
          ...evidenceView(issue.id, assignment.id, evidence, isHidden),
          deadline: assignment.events.at(-1)!.deadline,
          endedAt: assignment.endedAt,
          endReason: assignment.endReason,
        })),
    };
  });
}

function evidenceView(
  issueId: number,
  assignmentId: number,
  all: Evidence,
  isHidden: (submission: RepairSubmission) => boolean,
) {
  const withUrls = <Entry extends { photos: { id: number }[] }>(
    entry: Entry,
  ) => ({
    ...entry,
    photos: entry.photos.map((photo) => ({
      ...photo,
      ...photoUrls(issueId, photo.id),
    })),
  });
  const isOfJob = (entry: { assignmentId: number }) =>
    entry.assignmentId === assignmentId;
  return {
    progressUpdates: all.progressUpdates.filter(isOfJob).map(withUrls),
    submissions: all.submissions
      .filter(isOfJob)
      .map((submission) =>
        isHidden(submission) ? hiddenView(submission) : withUrls(submission),
      ),
  };
}

export async function openJobViews(
  connection: Connection,
  issues: Issue[],
  config: DeadlineConfig,
) {
  const ids = issues.map((issue) => issue.id);
  const open = await findOpenAssignments(connection, ids);
  const priorityTimes = await findPriorityTimes(connection, [...open.keys()]);
  const calendar = await loadCalendar(connection, config);
  return new Map(
    issues
      .filter((issue) => open.has(issue.id))
      .map((issue) => {
        const job = open.get(issue.id)!;
        const suggestion = newDeadlineSuggestion(
          issue,
          job,
          priorityTimes.get(issue.id),
          config,
          calendar,
        );
        return [
          issue.id,
          {
            ...jobSummary(job),
            ...readClock(job.events, new Date(), issue.priority!, calendar),
            isStartedLate: isStartedLate(job.startedAt, job.events),
            suggestedDeadline: suggestion,
            events: job.events,
          },
        ];
      }),
  );
}

function jobSummary({
  id,
  contractor: { id: contractorId, companyName, contactPhone },
  instructions,
  assignedAt,
  startedAt,
  phoneStartedAt,
}: Assignment) {
  return {
    id,
    contractor: { id: contractorId, companyName, contactPhone },
    instructions,
    assignedAt,
    startedAt,
    phoneStartedAt,
  };
}

// After the priority of an assigned issue changes, the Officer sees the default
// deadline of the new priority until someone sets the deadline again.
function newDeadlineSuggestion(
  issue: Issue,
  job: Assignment,
  prioritySetAt: Date | undefined,
  config: DeadlineConfig,
  calendar: WorkCalendar,
): Day | null {
  const lastSet = job.events.findLast((event) =>
    ["STARTED", "EXTENDED", "SHORTENED"].includes(event.type),
  )!;
  if (!prioritySetAt || prioritySetAt <= lastSet.at) {
    return null;
  }
  const { day } = defaultDeadline(issue.priority!, config, calendar);
  return day === job.events.at(-1)!.deadline ? null : day;
}
