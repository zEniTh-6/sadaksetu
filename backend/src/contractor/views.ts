import type { Connection } from "oracledb";
import type { Assignment } from "../db/assignments";
import {
  findEvidence,
  type ProgressUpdate,
  type RepairSubmission,
} from "../db/evidence";
import { findEvidencePhotos, type EvidencePhoto } from "../db/issuePhotos";
import { findIssueDisputes } from "../db/disputes";
import { findIssue } from "../db/issues";
import { isMultiDay } from "../domain/dailyProgress";
import { readClock } from "../domain/deadlineClock";
import type { PriorityConfig } from "../domain/priority";
import { checkedText } from "../domain/recordings";
import { dayInCity, type WorkCalendar } from "../domain/workingDays";
import { anonymousAnswers } from "../issues/disputeAnswers";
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
  const photos = await findEvidencePhotos(connection, issue.id);
  const path = `/contractor/jobs/${issue.id}`;
  return {
    issueId: issue.id,
    jobId: job.id,
    reference: issueReference(issue.id),
    status: issue.status,
    priority,
    priorityName: priorityNames[priority],
    // An unchecked text may be wrong or name people.
    description:
      checkedText(issue) ?? "SMKC has not checked the description yet.",
    reportedAt: issue.createdAt,
    latitude: issue.latitude,
    longitude: issue.longitude,
    photoUrl: `${path}/photo`,
    thumbnailUrl: `${path}/thumbnail`,
    instructions: job.instructions,
    reopening: await reopening(connection, job),
    assignedAt: job.assignedAt,
    startedAt: job.startedAt,
    phoneStartedAt: job.phoneStartedAt,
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
      ...remainingWork(submission, photos, path),
    })),
  };
}

// Why the issue was reopened, if this job came from a dispute.
async function reopening(
  connection: Connection,
  { issueId, repairRound }: Assignment,
) {
  const dispute = (await findIssueDisputes(connection, issueId)).find(
    (entry) =>
      entry.repairRound === repairRound - 1 &&
      (entry.decision === "SAME_CONTRACTOR" ||
        entry.decision === "NEW_ASSIGNMENT"),
  );
  return dispute
    ? {
        reason: dispute.decisionReason!,
        answers: await anonymousAnswers(
          connection,
          dispute,
          "/contractor/jobs",
        ),
      }
    : null;
}

// Of a visit, the contractor sees only the photos that show what is left to do.
function remainingWork(
  { state, decidedFinding, decidedVisitId }: RepairSubmission,
  photos: EvidencePhoto[],
  path: string,
) {
  const isPartlyRepaired =
    state === "REJECTED" && decidedFinding === "PARTLY_REPAIRED";
  return {
    isPartlyRepaired,
    sitePhotos: isPartlyRepaired
      ? photos
          .filter((photo) => photo.inspectionId === decidedVisitId)
          .map((photo) => photoView(photo, path))
      : [],
  };
}

function photoView({ id, capturedAt }: EvidencePhoto, path: string) {
  return {
    id,
    capturedAt,
    photoUrl: `${path}/photos/${id}`,
    thumbnailUrl: `${path}/photos/${id}/thumbnail`,
  };
}

function entryView(entry: ProgressUpdate, path: string) {
  return {
    id: entry.id,
    workDate: entry.workDate,
    note: entry.note,
    receivedAt: entry.receivedAt,
    photos: entry.photos.map((photo) => photoView(photo, path)),
  };
}
