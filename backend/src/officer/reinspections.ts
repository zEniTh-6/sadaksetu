import type { Connection } from "oracledb";
import { findReinspectors } from "../admin/disputes";
import type { Config } from "../config";
import { insertAuditEntry } from "../db/auditLog";
import {
  endReinspection,
  findDisputeOfReinspection,
  findOpenDisputes,
  type Dispute,
  type Reinspection,
} from "../db/disputes";
import { findSubmission } from "../db/evidence";
import {
  findEntityByRequestId,
  insertRequestId,
  isRequestIdUsed,
} from "../db/idempotencyKeys";
import { hasJobFlag } from "../db/issueFlags";
import {
  findEvidencePhotos,
  findReportPhotoDetails,
  insertPhoto,
} from "../db/issuePhotos";
import {
  findIssue,
  findIssuesByIds,
  lockIssue,
  type Issue,
} from "../db/issues";
import { insertNotification } from "../db/notifications";
import { withConnection, withTransaction } from "../db/pool";
import {
  findDisputeVisits,
  findSubmissionVisits,
  finishVisit,
  insertVisit,
  markUncertainPlace,
  type DisputeVisit,
} from "../db/siteInspections";
import { findActiveAdmins, lockUser, type User } from "../db/users";
import { isPending } from "../domain/disputes";
import { isWaitTooLong } from "../domain/lateWork";
import { checkLocation } from "../domain/locationCheck";
import { findTimeProblem } from "../domain/phoneTime";
import { otherStart } from "../domain/visitStart";
import { HttpError } from "../errors";
import { anonymousAnswers } from "../issues/disputeAnswers";
import { checkPhoto } from "../issues/photo";
import { raiseJobFlag } from "../issues/systemFlags";
import { issueSummary } from "../issues/views";
import { loadCalendar } from "./assignments";
import { FINDING_NAMES } from "./verification";
import type { ReinspectionForm, SitePhotoForm } from "./verificationForms";
import { photoView, visitView } from "./verificationViews";

export type ReinspectionSettings = Pick<
  Config,
  "verification" | "locationCheck" | "reports"
>;

interface OwnReinspection {
  dispute: Dispute;
  reinspection: Reinspection;
}

// Undefined also for an Officer who may not check this repair.
async function findOwn(
  connection: Connection,
  officer: User,
  id: number,
  settings: ReinspectionSettings,
): Promise<OwnReinspection | undefined> {
  const dispute = await findDisputeOfReinspection(connection, id);
  const officers =
    dispute && (await findReinspectors(connection, dispute, settings));
  return dispute && officers?.includes(officer.id)
    ? {
        dispute,
        reinspection: dispute.reinspections.find((entry) => entry.id === id)!,
      }
    : undefined;
}

// The longest wait comes first.
export function reinspectionList(
  officer: User,
  settings: ReinspectionSettings &
    Pick<Config, "alerts" | "deadlines" | "priority">,
) {
  return withConnection(async (connection) => {
    const calendar = await loadCalendar(connection, settings.deadlines);
    const now = new Date();
    const own: (OwnReinspection & { visits: DisputeVisit[] })[] = [];
    for (const dispute of await findOpenDisputes(connection)) {
      const reinspection = dispute.reinspections.find(isPending);
      const officers = await findReinspectors(connection, dispute, settings);
      if (reinspection && officers.includes(officer.id)) {
        const visits = (
          await findDisputeVisits(connection, dispute.issueId)
        ).filter(({ reinspectionId }) => reinspectionId === reinspection.id);
        own.push({ dispute, reinspection, visits });
      }
    }
    const issues = await findIssuesByIds(
      connection,
      own.map(({ dispute }) => dispute.issueId),
    );
    return own
      .map(({ dispute, reinspection, visits }) => {
        const issue = issues.get(dispute.issueId)!;
        return {
          ...issueSummary(issue),
          priority: issue.priority!,
          priorityName: settings.priority.names[issue.priority!],
          reinspectionId: reinspection.id,
          reason: reinspection.reason,
          waitingSince: reinspection.askedAt,
          isWaitingLong: isWaitTooLong(
            reinspection.askedAt,
            now,
            settings.alerts.reinspectionLimitDays,
            calendar,
          ),
          hasOwnVisit: visits.some(({ officerId }) => officerId === officer.id),
          otherStartedAt: otherStart(visits, officer.id, now),
        };
      })
      .sort((a, b) => a.waitingSince.getTime() - b.waitingSince.getTime());
  });
}

// What the citizens say is shown without who said it.
export function reinspectionView(
  officer: User,
  id: number,
  settings: ReinspectionSettings,
) {
  return withConnection(async (connection) => {
    const own = await findOwn(connection, officer, id, settings);
    if (!own) {
      return undefined;
    }
    const { dispute, reinspection } = own;
    const issue = (await findIssue(dispute.issueId))!;
    const photos = await findEvidencePhotos(connection, issue.id);
    const visits = await findDisputeVisits(connection, issue.id);
    const verifiedBy = await findSubmissionVisits(
      connection,
      dispute.submissionId,
    );
    const toPhoto = photoView(issue);
    return {
      ...issueSummary(issue),
      reinspectionId: id,
      reason: reinspection.reason,
      waitingSince: reinspection.askedAt,
      state: stateOf(reinspection),
      isOwnVerification: verifiedBy.some(
        ({ officerId, finishedAt }) => finishedAt && officerId === officer.id,
      ),
      maxSitePhotos: settings.verification.maxSitePhotos,
      reportPhoto: await findReportPhotoDetails(issue.id),
      repairPhotos: photos
        .filter(({ submissionId }) => submissionId === dispute.submissionId)
        .map(toPhoto),
      answers: await anonymousAnswers(connection, dispute),
      visits: visits
        .filter(({ reinspectionId }) => reinspectionId === id)
        .map((visit) => ({
          ...visitView(visit, officer.id),
          flags: [],
          photos: photos
            .filter(({ inspectionId }) => inspectionId === visit.id)
            .map(toPhoto),
        })),
    };
  });
}

function stateOf({ finishedAt, cancelledAt }: Reinspection) {
  if (finishedAt) {
    return "FINISHED" as const;
  }
  return cancelledAt ? ("CANCELLED" as const) : ("OPEN" as const);
}

interface LockedReinspection {
  issue: Issue;
  reinspection: Reinspection;
  // The job whose repair is disputed.
  assignmentId: number;
  // The own visit, if one was started.
  visit: DisputeVisit | undefined;
}

// The lock makes a decision of the Admin wait for this, or this for it.
async function lockOwn(
  connection: Connection,
  officer: User,
  id: number,
  settings: ReinspectionSettings,
): Promise<LockedReinspection> {
  const found = await findOwn(connection, officer, id, settings);
  const issue = found && (await lockIssue(connection, found.dispute.issueId));
  const own = issue && (await findOwn(connection, officer, id, settings));
  if (!own) {
    throw new HttpError(404, "Not found");
  }
  const visits = await findDisputeVisits(connection, issue.id);
  const repair = await findSubmission(connection, own.dispute.submissionId);
  return {
    issue,
    assignmentId: repair!.assignmentId,
    reinspection: own.reinspection,
    visit: visits.find(
      ({ reinspectionId, officerId }) =>
        reinspectionId === id && officerId === officer.id,
    ),
  };
}

function refuseEnded({ finishedAt, cancelledAt }: Reinspection): void {
  if (cancelledAt) {
    throw new HttpError(
      409,
      "This visit was cancelled, because the issue was reopened.",
      "ISSUE_CHANGED",
    );
  }
  if (finishedAt) {
    throw new HttpError(
      409,
      "An Officer has already finished this visit.",
      "ISSUE_CHANGED",
    );
  }
}

// Returns false if this photo was sent before.
export async function addReinspectionPhoto(
  officer: User,
  id: number,
  form: SitePhotoForm,
  content: Buffer | undefined,
  receivedAt: Date,
  settings: ReinspectionSettings,
): Promise<boolean> {
  const photo = await checkPhoto(content);
  return withTransaction(async (connection) => {
    await lockUser(connection, officer.id);
    const own = await lockOwn(connection, officer, id, settings);
    const { issue, reinspection } = own;
    const photos = (await findEvidencePhotos(connection, issue.id)).filter(
      ({ inspectionId }) => own.visit && inspectionId === own.visit.id,
    );
    const requestId = form.client_request_id;
    if (await isRequestIdUsed(connection, officer.id, requestId)) {
      const earlier = await findEntityByRequestId(
        connection,
        officer.id,
        requestId,
        "SITE_PHOTO",
      );
      if (!photos.some((entry) => entry.id === earlier)) {
        throw new HttpError(409, "This client_request_id was used before.");
      }
      return false;
    }
    refuseEnded(reinspection);
    const { maxSitePhotos } = settings.verification;
    if (photos.length >= maxSitePhotos) {
      throw new HttpError(
        409,
        `A visit can have ${maxSitePhotos} photos. Save what you found.`,
      );
    }
    const visitId =
      own.visit?.id ??
      (await insertVisit(connection, {
        issueId: issue.id,
        officerId: officer.id,
        reinspectionId: id,
      }));
    const photoId = await insertPhoto(connection, {
      ...photo,
      kind: "INSPECTION",
      inspectionId: visitId,
      issueId: issue.id,
      uploadedBy: officer.id,
      capturedAt: form.captured_at,
      deviceTime: form.device_time,
      receivedAt,
      latitude: form.device_lat,
      longitude: form.device_lng,
      accuracyM: form.device_accuracy_m,
    });
    await insertRequestId(
      connection,
      officer.id,
      requestId,
      "SITE_PHOTO",
      photoId,
    );
    await insertAuditEntry(connection, {
      actor: officer,
      action: "SITE_PHOTO_ADDED",
      entityType: "SITE_INSPECTION",
      entityId: visitId,
      issueId: issue.id,
      evidenceRefs: `photo:${photoId},reinspection:${id}`,
    });
    await recordPlace(connection, issue, visitId, form, settings);
    const problem = findTimeProblem(
      { at: form.captured_at, deviceTime: form.device_time, receivedAt },
      settings.reports.phoneTime,
    );
    const subject = { assignmentId: own.assignmentId, inspectionId: visitId };
    if (problem && !(await hasJobFlag(connection, "TIME_MISMATCH", subject))) {
      await raiseJobFlag(
        connection,
        issue.id,
        "TIME_MISMATCH",
        `Site photo of the Officer: ${problem}`,
        subject,
      );
    }
    return true;
  });
}

// The Admin sees this next to the finding.
async function recordPlace(
  connection: Connection,
  issue: Issue,
  visitId: number,
  form: SitePhotoForm,
  { locationCheck }: ReinspectionSettings,
): Promise<void> {
  if (form.device_lat === undefined || form.device_lng === undefined) {
    await markUncertainPlace(connection, visitId, "is_location_missing");
    return;
  }
  const device = { latitude: form.device_lat, longitude: form.device_lng };
  const accuracyM = form.device_accuracy_m ?? null;
  if (checkLocation(issue, device, accuracyM, locationCheck).length > 0) {
    await markUncertainPlace(connection, visitId, "is_far_away");
  }
}

export async function saveReinspection(
  officer: User,
  id: number,
  form: ReinspectionForm,
  settings: ReinspectionSettings,
): Promise<void> {
  await withTransaction(async (connection) => {
    await lockUser(connection, officer.id);
    const own = await lockOwn(connection, officer, id, settings);
    const { issue, reinspection, visit } = own;
    const requestId = form.clientRequestId;
    if (await isRequestIdUsed(connection, officer.id, requestId)) {
      const earlier = await findEntityByRequestId(
        connection,
        officer.id,
        requestId,
        "FINDING",
      );
      if (!visit || earlier !== visit.id) {
        throw new HttpError(409, "This clientRequestId was used before.");
      }
      return;
    }
    refuseEnded(reinspection);
    if (!visit) {
      throw new HttpError(409, "Take a site photo first.");
    }
    await finishVisit(connection, visit.id, form);
    await endReinspection(connection, id, "finished_at");
    await insertRequestId(
      connection,
      officer.id,
      requestId,
      "FINDING",
      visit.id,
    );
    await insertAuditEntry(connection, {
      actor: officer,
      action: "FINDING_SAVED",
      entityType: "SITE_INSPECTION",
      entityId: visit.id,
      issueId: issue.id,
      newValue: form.finding,
      evidenceRefs: `reinspection:${id}`,
    });
    for (const userId of await findActiveAdmins(connection)) {
      await insertNotification(connection, {
        userId,
        issueId: issue.id,
        eventType: "REINSPECTION_DONE",
        message: FINDING_NAMES[form.finding],
      });
    }
  });
}
