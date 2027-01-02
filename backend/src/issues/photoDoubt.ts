import type { Connection } from "oracledb";
import type { ReportConfig } from "../config";
import { confirmPhoto, findAiCheck } from "../db/aiResults";
import { insertAuditEntry } from "../db/auditLog";
import {
  findEntityByRequestId,
  insertRequestId,
  isRequestIdUsed,
} from "../db/idempotencyKeys";
import { findOpenReportFlag } from "../db/issueFlags";
import {
  findPhotoIssue,
  findReportPhotoId,
  insertPhoto,
  markReplaced,
} from "../db/issuePhotos";
import { lockIssue, type Issue } from "../db/issues";
import { withConnection, withTransaction } from "../db/pool";
import { lockUser, type User } from "../db/users";
import { HttpError } from "../errors";
import { checkPhoto } from "./photo";
import type { NewPhotoForm } from "./reportForm";
import { checkReportLimit, flagPhotoTime, queuePhotoChecks } from "./reports";
import { clearReportFlags, raiseSystemFlag } from "./systemFlags";

// photoDoubt is what the citizen is asked about the photo, or null. Once the
// report is reviewed, or an Officer has cleared the flag, there is nothing to
// choose.
export async function photoCheckView(issue: Issue) {
  if (issue.status !== "REPORTED" || issue.closure) {
    return { isPhotoBeingChecked: false, photoDoubt: null };
  }
  const check = await findAiCheck(issue.id);
  const flag = await withConnection((connection) =>
    findOpenReportFlag(connection, issue.id, "AI_INVALID"),
  );
  return {
    isPhotoBeingChecked: check.state === "PENDING",
    photoDoubt:
      check.state === "DONE" &&
      check.verdict === "INVALID" &&
      flag !== undefined
        ? { reason: check.reason, isConfirmed: check.confirmedAt !== null }
        : null,
  };
}

async function lockDoubtedReport(
  connection: Connection,
  citizen: User,
  issueId: number,
): Promise<void> {
  const issue = await lockIssue(connection, issueId);
  if (!issue || issue.reporterId !== citizen.id) {
    throw new HttpError(404, "Not found");
  }
  if (issue.status !== "REPORTED" || issue.closure) {
    throw new HttpError(409, "SMKC has already reviewed this report.");
  }
  if (!(await findOpenReportFlag(connection, issueId, "AI_INVALID"))) {
    throw new HttpError(409, "This photo does not need to be changed.");
  }
}

// "Submit anyway". The flag stays, so that an Officer looks at the photo.
export async function keepPhoto(citizen: User, issueId: number): Promise<void> {
  await withTransaction(async (connection) => {
    await lockDoubtedReport(connection, citizen, issueId);
    const photoId = (await findReportPhotoId(connection, issueId))!;
    if (await confirmPhoto(connection, photoId)) {
      await insertAuditEntry(connection, {
        actor: citizen,
        action: "PHOTO_KEPT",
        entityType: "ISSUE",
        entityId: issueId,
        issueId,
        reason: "The citizen confirmed this report",
        evidenceRefs: `photo:${photoId}`,
      });
    }
  });
}

// The earlier photo stays for the staff. Returns false if this request was
// saved before.
export async function replacePhoto(
  citizen: User,
  issueId: number,
  form: NewPhotoForm,
  upload: Buffer | undefined,
  receivedAt: Date,
  config: ReportConfig,
): Promise<boolean> {
  const photo = await checkPhoto(upload);
  return withTransaction(async (connection) => {
    await lockUser(connection, citizen.id);
    const requestId = form.client_request_id;
    if (await isRequestIdUsed(connection, citizen.id, requestId)) {
      const savedId = await findEntityByRequestId(
        connection,
        citizen.id,
        requestId,
        "REPORT_PHOTO",
      );
      const savedFor = savedId && (await findPhotoIssue(connection, savedId));
      if (savedFor !== issueId) {
        throw new HttpError(409, "This client_request_id was used before.");
      }
      return false;
    }
    await lockDoubtedReport(connection, citizen, issueId);
    await checkReportLimit(connection, citizen, config);

    const oldId = (await findReportPhotoId(connection, issueId))!;
    await markReplaced(connection, oldId);
    const photoId = await insertPhoto(connection, {
      kind: "REPORT",
      ...photo,
      issueId,
      uploadedBy: citizen.id,
      capturedAt: form.captured_at,
      deviceTime: form.device_time,
      receivedAt,
      latitude: form.device_lat,
      longitude: form.device_lng,
      accuracyM: form.device_accuracy_m,
    });
    await insertRequestId(
      connection,
      citizen.id,
      requestId,
      "REPORT_PHOTO",
      photoId,
    );
    await insertAuditEntry(connection, {
      actor: citizen,
      action: "PHOTO_REPLACED",
      entityType: "ISSUE",
      entityId: issueId,
      issueId,
      evidenceRefs: `photo:${oldId},photo:${photoId}`,
    });
    await clearReportFlags(
      connection,
      issueId,
      ["AI_INVALID"],
      "The citizen took a new photo",
    );
    await queuePhotoChecks(connection, photoId, config);
    await raiseSystemFlag(
      connection,
      issueId,
      "VALIDATION_PENDING",
      "The new photo has not been checked yet",
      { photoId },
    );
    await flagPhotoTime(connection, issueId, form, receivedAt, config);
    return true;
  });
}
