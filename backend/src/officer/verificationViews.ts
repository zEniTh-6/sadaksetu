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
  type EvidencePhoto,
  type PhotoDetails,
} from "../db/issuePhotos";
import { findIssuesWithWaitingRepair, type Issue } from "../db/issues";
import { withConnection } from "../db/pool";
import {
  findIssueVisits,
  findOwnCurrentVisits,
  type RepairVisit,
} from "../db/siteInspections";
import { distanceM } from "../domain/geo";
import { readClock } from "../domain/deadlineClock";
import { PRIORITIES } from "../domain/priority";
import { readDecision } from "../domain/repairDecision";
import { issueSummary } from "../issues/views";
import { loadCalendar } from "./assignments";
import { hiddenFrom, hiddenView, photoUrls } from "./hiddenRepairs";
import { mayVerify } from "./verification";

type Settings = Pick<Config, "deadlines" | "priority" | "verification">;

// The repairs that wait for a visit or a decision. Nothing here says what the
// contractor sent, because the Officer may not have been there yet.
export function visitList(officerId: number, settings: Settings) {
  return withConnection(async (connection) => {
    const issues = await findIssuesWithWaitingRepair(connection);
    const jobs = await findOpenAssignments(
      connection,
      issues.map(({ id }) => id),
    );
    const calendar = await loadCalendar(connection, settings.deadlines);
    const submissions = new Map(
      (await findWaitingSubmissions(connection)).map((submission) => [
        submission.issueId,
        submission,
      ]),
    );
    const ownVisits = await findOwnCurrentVisits(connection, officerId);
    return issues
      .filter(
        ({ id }) =>
          submissions.has(id) &&
          jobs.has(id) &&
          mayVerify(officerId, jobs.get(id)!, settings),
      )
      .map((issue) => {
        const { deadline, isPaused, isOverdue, remainingDays } = readClock(
          jobs.get(issue.id)!.events,
          new Date(),
          issue.priority!,
          calendar,
        );
        const submission = submissions.get(issue.id)!;
        return {
          ...issueSummary(issue),
          priority: issue.priority!,
          priorityName: settings.priority.names[issue.priority!],
          deadline,
          isPaused,
          isOverdue,
          remainingDays,
          submissionId: submission.id,
          submittedAt: submission.sentAt,
          ownVisit: visitState(
            ownVisits.filter((visit) => visit.submissionId === submission.id),
          ),
        };
      })
      .sort(
        (a, b) =>
          PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) ||
          a.deadline.localeCompare(b.deadline) ||
          a.submissionId - b.submissionId,
      );
  });
}

function visitState(own: RepairVisit[]): "NONE" | "STARTED" | "FINISHED" {
  if (own.some((visit) => !visit.finishedAt)) {
    return "STARTED";
  }
  return own.length > 0 ? "FINISHED" : "NONE";
}

// Every attempt to repair an issue, with the visits and the decision. Returns
// undefined if nothing was submitted.
export function repairsView(
  issue: Issue,
  officerId: number,
  settings: Settings,
) {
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
    const isHidden = hiddenFrom(officerId, visits);
    const job = jobs.find(({ id }) => id === submissions.at(-1)!.assignmentId)!;
    const sitePhoto = photoView(issue);

    return {
      ...issueSummary(issue),
      priority: issue.priority!,
      priorityName: settings.priority.names[issue.priority!],
      ...readClock(job.events, new Date(), issue.priority!, calendar),
      reportPhoto: reportPhoto && {
        ...reportPhoto,
        photoUrl: `/issues/${issue.id}/photo`,
        thumbnailUrl: `/issues/${issue.id}/thumbnail`,
        distanceM: distanceTo(issue, reportPhoto),
      },
      // Flags about one submission are shown with it.
      flags: flags.filter((flag) => flag.submissionId === null),
      mayVerify: mayVerify(officerId, job, settings),
      maxSitePhotos: settings.verification.maxSitePhotos,
      submissions: submissions.map((submission) =>
        isHidden(submission)
          ? hiddenView(submission)
          : {
              ...submissionView(submission, jobs, flags),
              photos: submission.photos.map(sitePhoto),
              visits: visits
                .filter((visit) => visit.submissionId === submission.id)
                .map((visit) => ({
                  ...visitView(visit, officerId),
                  flags: flags.filter((flag) => flag.inspectionId === visit.id),
                  photos: photos
                    .filter((photo) => photo.inspectionId === visit.id)
                    .map(sitePhoto),
                })),
              decision: readDecision(
                officerId,
                visits.filter((visit) => visit.submissionId === submission.id),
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
    decidedAt: submission.decidedAt,
    decisionReason: submission.decisionReason,
    completedAt: isApproved ? job.completedAt : null,
    isOnTime: isApproved ? job.isOnTime : null,
    // Flags about a visit are shown with the visit.
    flags: flags.filter(
      (flag) =>
        flag.submissionId === submission.id && flag.inspectionId === null,
    ),
  };
}

function visitView(visit: RepairVisit, officerId: number) {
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
  };
}

function photoView(issue: Issue) {
  return ({
    id,
    capturedAt,
    deviceTime,
    receivedAt,
    latitude,
    longitude,
    accuracyM,
  }: EvidencePhoto) => ({
    id,
    capturedAt,
    deviceTime,
    receivedAt,
    latitude,
    longitude,
    accuracyM,
    distanceM: distanceTo(issue, { latitude, longitude }),
    ...photoUrls(issue.id, id),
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
