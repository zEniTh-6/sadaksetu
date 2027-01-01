import type { Connection } from "oracledb";
import type { ReportConfig } from "../config";
import { insertAuditEntry } from "../db/auditLog";
import { findEntityByRequestId, insertRequestId } from "../db/idempotencyKeys";
import { insertPhoto } from "../db/issuePhotos";
import {
  countReportsInLastHour,
  insertStatusChange,
  insertIssue,
} from "../db/issues";
import { insertJob } from "../db/jobs";
import { withConnection, withTransaction } from "../db/pool";
import { lockUser, type User } from "../db/users";
import { metresOutsideCity } from "../domain/cityBoundary";
import { FIRST_STATUS } from "../domain/issueStatus";
import { findWard } from "../domain/wards";
import { HttpError } from "../errors";
import { checkPhoto, type CheckedPhoto } from "./photo";
import type { ReportForm } from "./reportForm";
import { raiseSystemFlag } from "./systemFlags";

export interface ReportResult {
  issueId: number;
  isNew: boolean;
}

export async function submitReport(
  citizen: User,
  form: ReportForm,
  upload: Buffer | undefined,
  receivedAt: Date,
  config: ReportConfig,
): Promise<ReportResult> {
  const earlier = await withConnection((connection) =>
    findEntityByRequestId(
      connection,
      citizen.id,
      form.client_request_id,
      "ISSUE",
    ),
  );
  if (earlier !== undefined) {
    return { issueId: earlier, isNew: false };
  }

  const metresOutside = metresOutsideCity({
    latitude: form.lat,
    longitude: form.lng,
  });
  if (metresOutside > config.boundaryMarginM) {
    throw new HttpError(
      400,
      "This place is outside the Sangli-Miraj-Kupwad city limits.",
      "OUTSIDE_CITY",
    );
  }
  await withConnection((connection) =>
    checkReportLimit(connection, citizen, config),
  );
  const photo = await checkPhoto(upload);

  return withTransaction(async (connection) => {
    // Two copies of the same request wait for each other here, so the checks
    // are repeated once the lock is held.
    await lockUser(connection, citizen.id);
    const existing = await findEntityByRequestId(
      connection,
      citizen.id,
      form.client_request_id,
      "ISSUE",
    );
    if (existing !== undefined) {
      return { issueId: existing, isNew: false };
    }
    await checkReportLimit(connection, citizen, config);

    const issueId = await saveReport(
      connection,
      citizen,
      form,
      photo,
      receivedAt,
      config,
    );
    await raiseSystemFlag(
      connection,
      issueId,
      "VALIDATION_PENDING",
      "The photo has not been checked yet",
    );
    if (metresOutside > 0) {
      await raiseSystemFlag(
        connection,
        issueId,
        "OUTSIDE_BOUNDARY",
        `${Math.ceil(metresOutside)} m outside the city outline`,
      );
    }
    return { issueId, isNew: true };
  });
}

export async function checkReportLimit(
  connection: Connection,
  citizen: User,
  config: ReportConfig,
): Promise<void> {
  const reports = await countReportsInLastHour(connection, citizen.id);
  if (reports >= config.reportsPerHour) {
    throw new HttpError(
      429,
      `You can send ${config.reportsPerHour} reports per hour. Try again later.`,
      "TOO_MANY_REPORTS",
    );
  }
}

export async function queuePhotoChecks(
  connection: Connection,
  photoId: number,
  { jobMaxAttempts, aiJobAttempts }: ReportConfig,
): Promise<void> {
  await insertJob(connection, "LOCATION_CHECK", photoId, jobMaxAttempts);
  await insertJob(connection, "PHOTO_HASH_CHECK", photoId, jobMaxAttempts);
  await insertJob(connection, "AI_CHECK", photoId, aiJobAttempts);
}

async function saveReport(
  connection: Connection,
  citizen: User,
  form: ReportForm,
  photo: CheckedPhoto,
  receivedAt: Date,
  config: ReportConfig,
): Promise<number> {
  const issueId = await insertIssue(connection, {
    reporterId: citizen.id,
    status: FIRST_STATUS,
    description: form.description,
    latitude: form.lat,
    longitude: form.lng,
    wardNumber: findWard({ latitude: form.lat, longitude: form.lng }),
  });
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
  await insertStatusChange(connection, {
    issueId,
    to: FIRST_STATUS,
    actor: citizen,
  });
  await insertRequestId(
    connection,
    citizen.id,
    form.client_request_id,
    "ISSUE",
    issueId,
  );
  await queuePhotoChecks(connection, photoId, config);
  const { jobMaxAttempts, aiJobAttempts } = config;
  await insertJob(connection, "FIND_RELATED", issueId, jobMaxAttempts);
  await insertJob(connection, "COMPARE_TEXTS", issueId, aiJobAttempts);
  await insertAuditEntry(connection, {
    actor: citizen,
    action: "ISSUE_REPORTED",
    entityType: "ISSUE",
    entityId: issueId,
    issueId,
    newValue: FIRST_STATUS,
    evidenceRefs: `photo:${photoId}`,
  });
  return issueId;
}
