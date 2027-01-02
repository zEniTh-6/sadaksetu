import type { Connection } from "oracledb";
import {
  findIssueAssignments,
  findOpenAssignments,
  type Assignment,
} from "../db/assignments";
import type { Config } from "../config";
import {
  findEvidence,
  findWaitingSubmissions,
  type RepairSubmission,
} from "../db/evidence";
import { findOpenFlags, type OpenFlag } from "../db/issueFlags";
import {
  findEvidencePhotos,
  findReportPhotoDetails,
  type PhotoDetails,
} from "../db/issuePhotos";
import { findIssuesWithWaitingRepair, type Issue } from "../db/issues";
import { withConnection } from "../db/pool";
import { findPublicMarks } from "../db/publicPhotos";
import {
  findIssueVisits,
  findWaitingVisits,
  type RepairVisit,
} from "../db/siteInspections";
import type { User } from "../db/users";
import { distanceM } from "../domain/geo";
import { lateArrival, readClock } from "../domain/deadlineClock";
import { isWaitTooLong } from "../domain/lateWork";
import { correctedTime } from "../domain/phoneTime";
import { PRIORITIES } from "../domain/priority";
import {
  currentVisits,
  latestRequest,
  readDecision,
  readWaiting,
} from "../domain/repairDecision";
import { otherStart } from "../domain/visitStart";
import { issueSummary } from "../issues/views";
import { loadCalendar } from "./assignments";
import { hiddenFrom, hiddenView, photoUrls } from "./hiddenRepairs";
import { mayVerify } from "./verification";

type Settings = Pick<Config, "deadlines" | "priority" | "verification">;

export async function findWaitingRepairs(
  connection: Connection,
  settings: Settings,
) {
  const issues = await findIssuesWithWaitingRepair(connection);
  const jobs = await findOpenAssignments(
    connection,
    issues.map(({ id }) => id),
  );
  const calendar = await loadCalendar(connection, settings.deadlines);
  const submissions = await findWaitingSubmissions(connection);
  const allVisits = await findWaitingVisits(connection);
  return submissions
    .flatMap((submission) => {
      const issue = issues.find(({ id }) => id === submission.issueId);
      const job = jobs.get(submission.issueId);
      if (!issue || !job) {
        return [];
      }
      const visits = allVisits.filter(
        (visit) => visit.submissionId === submission.id,
      );
      const { deadline, isPaused, isOverdue, remainingDays } = readClock(
        job.events,
        new Date(),
        issue.priority!,
        calendar,
      );
      const view = {
        ...issueSummary(issue),
        priority: issue.priority!,
        priorityName: settings.priority.names[issue.priority!],
        deadline,
        isPaused,
        isOverdue,
        remainingDays,
        submissionId: submission.id,
        submittedAt: submission.sentAt,
        ...readWaiting(submission.sentAt, visits),
      };
      return [{ job, submission, visits, view }];
    })
    .sort(
      ({ view: a }, { view: b }) =>
        PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) ||
        a.deadline.localeCompare(b.deadline) ||
        a.submissionId - b.submissionId,
    );
}

// The repairs that wait for a visit or a decision. Nothing here says what the
// contractor sent, because the Officer may not have been there yet.
export function visitList(
  officerId: number,
  settings: Settings & Pick<Config, "alerts">,
) {
  return withConnection(async (connection) => {
    const repairs = await findWaitingRepairs(connection, settings);
    const calendar = await loadCalendar(connection, settings.deadlines);
    const now = new Date();
    return repairs
      .filter(({ job }) => mayVerify(officerId, job, settings))
      .map(({ view, visits }) => ({
        ...view,
        ownVisit: visitState(
          visits.filter((visit) => visit.officerId === officerId),
          visits,
        ),
        isWaitingLong:
          view.waitingFor === "VISIT" &&
          isWaitTooLong(
            view.waitingSince,
            now,
            settings.alerts.visitLimitDays,
            calendar,
          ),
        otherStartedAt: otherStart(
          visits.filter(({ revisitOf }) => revisitOf === latestRequest(visits)),
          officerId,
          now,
        ),
      }));
  });
}

// The repairs that wait for the decision of an Admin.
export function decisionList(settings: Settings) {
  return withConnection(async (connection) => {
    const repairs = await findWaitingRepairs(connection, settings);
    return repairs
      .filter(({ view }) => view.waitingFor === "DECISION")
      .map(({ job, submission, view, visits }) => ({
        ...view,
        lateArrival: lateArrival(job.events, submission),
        finding: readDecision(visits, false).finding,
      }));
  });
}

function visitState(
  own: RepairVisit[],
  all: RepairVisit[],
): "NONE" | "STARTED" | "FINISHED" {
  const request = latestRequest(all);
  if (own.some((visit) => !visit.finishedAt && visit.revisitOf === request)) {
    return "STARTED";
  }
  const current = currentVisits(all);
  return own.some((visit) => current.includes(visit)) ? "FINISHED" : "NONE";
}

// Every attempt to repair an issue, with the visits and the decision. An Admin
// sees all of it. Returns undefined if nothing was submitted.
export function repairsView(issue: Issue, viewer: User, settings: Settings) {
  const officerId = viewer.role === "OFFICER" ? viewer.id : undefined;
  return withConnection(async (connection) => {
    const { submissions } = await findEvidence(connection, issue.id);
    if (submissions.length === 0) {
      return undefined;
    }
    const visits = await findIssueVisits(connection, issue.id);
    const photos = await findEvidencePhotos(connection, issue.id);
    const jobs = await findIssueAssignments(connection, issue.id);
    const calendar = await loadCalendar(connection, settings.deadlines);
    const flags = (await findOpenFlags([issue.id], officerId)).get(issue.id)!;
    const reportPhoto = await findReportPhotoDetails(issue.id);
    const isHidden =
      officerId === undefined ? () => false : hiddenFrom(officerId, visits);
    const last = submissions.at(-1)!;
    const job = jobs.find(({ id }) => id === last.assignmentId)!;
    const marks = await findPublicMarks(connection, issue.id);
    const toView = photoView(
      issue,
      officerId === undefined ? "/admin/repairs" : undefined,
    );
    // Null for a photo that can never be public.
    const withMark = <Photo extends { id: number }>(photo: Photo) => ({
      ...photo,
      isPublic: marks.get(photo.id) ?? null,
    });
    const toPhoto = (photo: PhotoDetails & { id: number }) =>
      withMark(toView(photo));
    const visitsOf = ({ id }: RepairSubmission) =>
      visits.filter((visit) => visit.submissionId === id);

    return {
      ...issueSummary(issue),
      priority: issue.priority!,
      priorityName: settings.priority.names[issue.priority!],
      // A reopened issue has a newer job than its last repair.
      ...readClock(jobs.at(-1)!.events, new Date(), issue.priority!, calendar),
      reportPhoto: reportPhoto && {
        ...withMark(reportPhoto),
        photoUrl: `/issues/${issue.id}/photo`,
        thumbnailUrl: `/issues/${issue.id}/thumbnail`,
        distanceM: distanceTo(issue, reportPhoto),
      },
      // Flags about one submission are shown with it.
      flags: flags.filter((flag) => flag.submissionId === null),
      waiting:
        last.state === "SUBMITTED"
          ? readWaiting(last.receivedAt, visitsOf(last))
          : null,
      mayVerify: officerId !== undefined && mayVerify(officerId, job, settings),
      maxSitePhotos: settings.verification.maxSitePhotos,
      submissions: submissions.map((submission) =>
        isHidden(submission)
          ? hiddenView(submission)
          : {
              ...submissionView(submission, jobs, flags),
              photos: submission.photos.map(toPhoto),
              visits: visitsOf(submission).map((visit) => ({
                ...visitView(visit, officerId),
                flags: flags.filter((flag) => flag.inspectionId === visit.id),
                photos: photos
                  .filter((photo) => photo.inspectionId === visit.id)
                  .map(toPhoto),
              })),
              decision: readDecision(
                visitsOf(submission),
                flags.some(
                  ({ type, submissionId }) =>
                    type === "REPAIR_MISMATCH" &&
                    submissionId === submission.id,
                ),
              ),
            },
      ),
    };
  });
}

function submissionView(
  submission: RepairSubmission,
  jobs: Assignment[],
  flags: OpenFlag[],
) {
  const job = jobs.find(({ id }) => id === submission.assignmentId)!;
  const isApproved = submission.state === "APPROVED";
  return {
    id: submission.id,
    state: submission.state,
    isHidden: false as const,
    receivedAt: submission.receivedAt,
    contractor: job.contractor.companyName,
    note: submission.note,
    isLocationMissing: submission.isLocationMissing,
    lateArrival: lateArrival(job.events, sentTimes(submission)),
    decidedAt: submission.decidedAt,
    decisionReason: submission.decisionReason,
    decidedFinding: submission.decidedFinding,
    completedAt: isApproved ? job.completedAt : null,
    isOnTime: isApproved ? job.isOnTime : null,
    // Flags about a visit are shown with the visit.
    flags: flags.filter(
      (flag) =>
        flag.submissionId === submission.id && flag.inspectionId === null,
    ),
  };
}

function sentTimes({ photos, receivedAt }: RepairSubmission) {
  const times = photos.flatMap(({ capturedAt, ...photo }) =>
    capturedAt ? correctedTime({ at: capturedAt, ...photo }).getTime() : [],
  );
  return {
    takenAt: times.length > 0 ? new Date(Math.max(...times)) : null,
    sentAt: photos[0]?.receivedAt ?? receivedAt,
  };
}

export function visitView(
  visit: Omit<RepairVisit, "submissionId">,
  officerId: number | undefined,
) {
  return {
    id: visit.id,
    officer: visit.officerName,
    isOwn: visit.officerId === officerId,
    finding: visit.finding,
    differenceReason: visit.differenceReason,
    notes: visit.notes,
    isFarAway: visit.isFarAway,
    isLocationMissing: visit.isLocationMissing,
    startedAt: visit.startedAt,
    finishedAt: visit.finishedAt,
    revisitAskedAt: visit.revisitAskedAt,
    revisitReason: visit.revisitReason,
    revisitOf: visit.revisitOf,
  };
}

export function photoView(issue: Issue, base?: string) {
  return ({
    id,
    capturedAt,
    deviceTime,
    receivedAt,
    latitude,
    longitude,
    accuracyM,
  }: PhotoDetails & { id: number }) => ({
    id,
    capturedAt,
    deviceTime,
    receivedAt,
    takenAt:
      capturedAt && correctedTime({ at: capturedAt, deviceTime, receivedAt }),
    latitude,
    longitude,
    accuracyM,
    distanceM: distanceTo(issue, { latitude, longitude }),
    ...photoUrls(issue.id, id, base),
  });
}

function distanceTo(
  issue: Issue,
  { latitude, longitude }: Pick<PhotoDetails, "latitude" | "longitude">,
): number | null {
  return latitude === null || longitude === null
    ? null
    : Math.round(distanceM(issue, { latitude, longitude }));
}
