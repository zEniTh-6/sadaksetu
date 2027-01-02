import type { Connection } from "oracledb";
import type { Config } from "../config";
import { insertAuditEntry } from "../db/auditLog";
import {
  findEntityByRequestId,
  insertRequestId,
  isRequestIdUsed,
} from "../db/idempotencyKeys";
import { hasJobFlag, insertUserFlag } from "../db/issueFlags";
import { findEvidencePhotos, insertPhoto } from "../db/issuePhotos";
import { lockIssue, type Issue } from "../db/issues";
import { insertNotification } from "../db/notifications";
import { withTransaction } from "../db/pool";
import {
  findCheckVisits,
  findOpenCheckOf,
  findSiteCheck,
  finishCheckVisit,
  finishSiteCheck,
  insertSiteCheck,
  type CheckVisit,
  type SiteCheck,
} from "../db/siteChecks";
import { insertVisit, markUncertainPlace } from "../db/siteInspections";
import { lockUser, type User } from "../db/users";
import { checkLocation } from "../domain/locationCheck";
import { findTimeProblem } from "../domain/phoneTime";
import { CHECK_FINDING_NAMES, CHECK_REASON_NAMES } from "../domain/siteCheck";
import { HttpError } from "../errors";
import { checkPhoto } from "../issues/photo";
import { raiseJobFlag } from "../issues/systemFlags";
import type {
  CheckFindingForm,
  CheckPhotoForm,
  SiteCheckForm,
} from "./siteCheckForms";

type Settings = Pick<Config, "verification" | "locationCheck" | "reports">;

// The status stays REPORTED. The report can still be decided at any time.
export async function requestSiteCheck(
  officer: User,
  issueId: number,
  { reason, note }: SiteCheckForm,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockIssue(connection, issueId);
    if (!issue) {
      throw new HttpError(404, "Not found");
    }
    if (issue.closure || issue.status !== "REPORTED") {
      throw new HttpError(
        409,
        "A site check can only be requested while a report is being reviewed.",
      );
    }
    if (await findOpenCheckOf(connection, issueId)) {
      throw new HttpError(409, "This report already waits for a site check.");
    }
    const checkId = await insertSiteCheck(connection, {
      issueId,
      reason,
      note,
      requestedBy: officer.id,
    });
    const text = [CHECK_REASON_NAMES[reason], note].filter(Boolean).join(": ");
    await insertUserFlag(
      connection,
      issueId,
      "PENDING_REVIEW",
      "A site check was requested",
      officer.id,
    );
    await insertAuditEntry(connection, {
      actor: officer,
      action: "SITE_CHECK_ASKED",
      entityType: "SITE_CHECK",
      entityId: checkId,
      issueId,
      newValue: "PENDING_REVIEW",
      reason: text,
    });
  });
}

interface LockedCheck {
  issue: Issue;
  check: SiteCheck;
  // The own visit, if one was started.
  visit: CheckVisit | undefined;
}

// The lock makes a decision about the report wait for this, or this for it.
async function lockCheck(
  connection: Connection,
  officer: User,
  id: number,
): Promise<LockedCheck> {
  const found = await findSiteCheck(connection, id);
  const issue = found && (await lockIssue(connection, found.issueId));
  if (!issue) {
    throw new HttpError(404, "Not found");
  }
  const visits = await findCheckVisits(connection, [id]);
  return {
    issue,
    check: (await findSiteCheck(connection, id))!,
    visit: visits.find(({ officerId }) => officerId === officer.id),
  };
}

function refuseEnded({ finishedAt, cancelledAt, cancelReason }: SiteCheck) {
  if (cancelledAt) {
    throw new HttpError(
      409,
      `This site check is no longer needed. ${cancelReason}.`,
      "ISSUE_CHANGED",
    );
  }
  if (finishedAt) {
    throw new HttpError(
      409,
      "Another Officer has already finished this site check.",
      "ISSUE_CHANGED",
    );
  }
}

async function findRepeated(
  connection: Connection,
  officer: User,
  requestId: string,
  type: "SITE_PHOTO" | "FINDING",
): Promise<number | null> {
  if (!(await isRequestIdUsed(connection, officer.id, requestId))) {
    return null;
  }
  const entityId = await findEntityByRequestId(
    connection,
    officer.id,
    requestId,
    type,
  );
  return entityId ?? 0;
}

const usedBefore = () =>
  new HttpError(409, "This client request id was used before.");

// Returns false if this photo was sent before.
export async function addCheckPhoto(
  officer: User,
  id: number,
  form: CheckPhotoForm,
  content: Buffer | undefined,
  receivedAt: Date,
  settings: Settings,
): Promise<boolean> {
  const photo = await checkPhoto(content);
  return withTransaction(async (connection) => {
    await lockUser(connection, officer.id);
    const { issue, check, visit } = await lockCheck(connection, officer, id);
    const own = (await findEvidencePhotos(connection, issue.id)).filter(
      ({ inspectionId }) => visit && inspectionId === visit.id,
    );
    const requestId = form.client_request_id;
    const earlier = await findRepeated(
      connection,
      officer,
      requestId,
      "SITE_PHOTO",
    );
    if (earlier !== null) {
      if (!own.some((entry) => entry.id === earlier)) {
        throw usedBefore();
      }
      return false;
    }
    refuseEnded(check);
    const { maxSitePhotos } = settings.verification;
    if (own.length >= maxSitePhotos) {
      throw new HttpError(
        409,
        `A visit can have ${maxSitePhotos} photos. Save what you found.`,
      );
    }
    const visitId =
      visit?.id ??
      (await insertVisit(connection, {
        issueId: issue.id,
        officerId: officer.id,
        siteCheckId: id,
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
      evidenceRefs: `photo:${photoId},site_check:${id}`,
    });
    await recordPlace(connection, issue, visitId, form, settings);
    const timeProblem = findTimeProblem(
      { at: form.captured_at, deviceTime: form.device_time, receivedAt },
      settings.reports.phoneTime,
    );
    if (timeProblem) {
      await raiseOnce(
        connection,
        issue.id,
        visitId,
        "TIME_MISMATCH",
        timeProblem,
      );
    }
    return true;
  });
}

// Here a missing location is flagged too, because the Officer who decides has
// to know whether somebody was really at the place.
async function recordPlace(
  connection: Connection,
  issue: Issue,
  visitId: number,
  form: CheckPhotoForm,
  { locationCheck }: Settings,
): Promise<void> {
  if (form.device_lat === undefined || form.device_lng === undefined) {
    await markUncertainPlace(connection, visitId, "is_location_missing");
    await raiseOnce(
      connection,
      issue.id,
      visitId,
      "LOCATION_MISMATCH",
      "The photo has no location",
    );
    return;
  }
  const mismatch = checkLocation(
    issue,
    { latitude: form.device_lat, longitude: form.device_lng },
    form.device_accuracy_m ?? null,
    locationCheck,
  ).find(({ type }) => type === "LOCATION_MISMATCH");
  if (mismatch) {
    await markUncertainPlace(connection, visitId, "is_far_away");
    await raiseOnce(
      connection,
      issue.id,
      visitId,
      "LOCATION_MISMATCH",
      mismatch.reason,
    );
  }
}

// One flag of each type for a visit.
async function raiseOnce(
  connection: Connection,
  issueId: number,
  inspectionId: number,
  type: "LOCATION_MISMATCH" | "TIME_MISMATCH",
  reason: string,
): Promise<void> {
  if (!(await hasJobFlag(connection, type, { inspectionId }))) {
    await raiseJobFlag(
      connection,
      issueId,
      type,
      `Site check of the Officer: ${reason}`,
      { inspectionId },
    );
  }
}

// The first finding ends the check. It decides nothing about the report.
export async function saveCheckFinding(
  officer: User,
  id: number,
  form: CheckFindingForm,
): Promise<void> {
  await withTransaction(async (connection) => {
    await lockUser(connection, officer.id);
    const { issue, check, visit } = await lockCheck(connection, officer, id);
    const requestId = form.clientRequestId;
    const earlier = await findRepeated(
      connection,
      officer,
      requestId,
      "FINDING",
    );
    if (earlier !== null) {
      if (!visit || earlier !== visit.id) {
        throw usedBefore();
      }
      return;
    }
    refuseEnded(check);
    if (!visit) {
      throw new HttpError(409, "Take a site photo first.");
    }
    await finishCheckVisit(connection, visit.id, form);
    await finishSiteCheck(connection, id);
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
      evidenceRefs: `site_check:${id}`,
    });
    if (check.requestedBy.id !== officer.id) {
      await insertNotification(connection, {
        userId: check.requestedBy.id,
        issueId: issue.id,
        eventType: "SITE_CHECK_DONE",
        message: CHECK_FINDING_NAMES[form.finding],
      });
    }
  });
}
