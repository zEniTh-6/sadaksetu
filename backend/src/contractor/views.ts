import type { Connection } from "oracledb";
import type { Assignment } from "../db/assignments";
import { findEvidence, type ProgressUpdate } from "../db/evidence";
import { findIssue } from "../db/issues";
import { isMultiDay } from "../domain/dailyProgress";
import { readClock } from "../domain/deadlineClock";
import type { PriorityConfig } from "../domain/priority";
import { dayInCity, type WorkCalendar } from "../domain/workingDays";
import { issueReference } from "../issues/views";

// Nothing about the citizens who reported or support the issue, and nothing
// that an earlier contractor sent.
export async function jobView(
  connection: Connection,
  job: Assignment,
  priorityNames: PriorityConfig["names"],
  calendar: WorkCalendar,
) {
  const issue = (await findIssue(job.issueId))!;
  const priority = issue.priority!;
  const now = new Date();
  const today = dayInCity(now);
  const clock = readClock(job.events, now, priority, calendar);
  const sent = await findEvidence(connection, issue.id, job.id);
  const path = `/contractor/jobs/${issue.id}`;
  return {
    issueId: issue.id,
    reference: issueReference(issue.id),
    status: issue.status,
    priority,
    priorityName: priorityNames[priority],
    description: issue.description,
    reportedAt: issue.createdAt,
    latitude: issue.latitude,
    longitude: issue.longitude,
    photoUrl: `${path}/photo`,
    thumbnailUrl: `${path}/thumbnail`,
    instructions: job.instructions,
    assignedAt: job.assignedAt,
    startedAt: job.startedAt,
    ...clock,
    events: job.events,
    isMultiDay:
      job.startedAt !== null &&
      isMultiDay(
        dayInCity(job.startedAt),
        clock.deadline,
        today,
        priority,
        calendar,
      ),
    hasPhotoToday: [...sent.progressUpdates, ...sent.submissions].some(
      ({ workDate }) => workDate === today,
    ),
    progressUpdates: sent.progressUpdates.map((update) =>
      entryView(update, path),
    ),
    submissions: sent.submissions.map((submission) => ({
      ...entryView(submission, path),
      state: submission.state,
      decidedAt: submission.decidedAt,
      decisionReason: submission.decisionReason,
    })),
  };
}

function entryView(entry: ProgressUpdate, path: string) {
  return {
    id: entry.id,
    workDate: entry.workDate,
    note: entry.note,
    receivedAt: entry.receivedAt,
    photos: entry.photos.map(({ id, capturedAt }) => ({
      id,
      capturedAt,
      photoUrl: `${path}/photos/${id}`,
      thumbnailUrl: `${path}/photos/${id}/thumbnail`,
    })),
  };
}
