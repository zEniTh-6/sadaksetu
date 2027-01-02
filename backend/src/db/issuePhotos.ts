import oracledb, { type Connection } from "oracledb";
import type { Location } from "../domain/geo";
import { query, queryOn, readBlob, timeBind } from "./pool";
import { isHiddenSql } from "./siteInspections";

export type PhotoKind =
  | "REPORT"
  // The earlier photo of a report after the citizen took a new one.
  | "REPLACED"
  // Added by the reporter later.
  | "INFO_ANSWER"
  | "PROGRESS"
  | "REPAIR"
  | "INSPECTION"
  | "FEEDBACK";

export interface NewPhoto {
  issueId: number;
  kind: Exclude<PhotoKind, "REPLACED">;
  progressUpdateId?: number;
  submissionId?: number;
  inspectionId?: number;
  feedbackAnswerId?: number;
  addedDetailId?: number;
  uploadedBy: number;
  content: Buffer;
  thumbnail: Buffer;
  mimeType: string;
  sha256: string;
  capturedAt?: Date;
  deviceTime?: Date;
  receivedAt: Date;
  latitude?: number;
  longitude?: number;
  accuracyM?: number;
}

export interface PhotoDetails {
  capturedAt: Date | null;
  deviceTime: Date | null;
  receivedAt: Date;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
}

interface PhotoDetailsRow {
  CAPTURED_AT: Date | null;
  DEVICE_TIME: Date | null;
  RECEIVED_AT: Date;
  LATITUDE: number | null;
  LONGITUDE: number | null;
  ACCURACY_M: number | null;
}

function numberBind(value: number | undefined) {
  return { val: value ?? null, type: oracledb.NUMBER };
}

export async function insertPhoto(
  connection: Connection,
  photo: NewPhoto,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO issue_photos (issue_id, kind, uploaded_by, content, thumbnail,
                               mime_type, size_bytes, sha256, captured_at,
                               device_time, received_at, latitude, longitude,
                               accuracy_m, progress_update_id, submission_id,
                               inspection_id, feedback_answer_id,
                               added_detail_id, created_at)
     VALUES (:issue_id, :kind, :uploaded_by, :content, :thumbnail,
             :mime_type, :size_bytes, :sha256, :captured_at,
             :device_time, :received_at, :latitude, :longitude,
             :accuracy_m, :progress_update_id, :submission_id,
             :inspection_id, :feedback_answer_id, :added_detail_id, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: photo.issueId,
      kind: photo.kind,
      uploaded_by: photo.uploadedBy,
      content: { val: photo.content, type: oracledb.DB_TYPE_BLOB },
      thumbnail: { val: photo.thumbnail, type: oracledb.DB_TYPE_BLOB },
      mime_type: photo.mimeType,
      size_bytes: photo.content.length,
      sha256: photo.sha256,
      captured_at: timeBind(photo.capturedAt),
      device_time: timeBind(photo.deviceTime),
      received_at: timeBind(photo.receivedAt),
      latitude: numberBind(photo.latitude),
      longitude: numberBind(photo.longitude),
      accuracy_m: numberBind(photo.accuracyM),
      progress_update_id: numberBind(photo.progressUpdateId),
      submission_id: numberBind(photo.submissionId),
      inspection_id: numberBind(photo.inspectionId),
      feedback_answer_id: numberBind(photo.feedbackAnswerId),
      added_detail_id: numberBind(photo.addedDetailId),
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function findReportPhotoDetails(
  issueId: number,
): Promise<(PhotoDetails & { id: number }) | undefined> {
  const [row] = await query<PhotoDetailsRow & { ID: number }>(
    `SELECT id, captured_at, device_time, received_at, latitude, longitude, accuracy_m
     FROM issue_photos WHERE issue_id = :issue_id AND kind = 'REPORT'`,
    { issue_id: issueId },
  );
  return row && { id: row.ID, ...toDetails(row) };
}

function toDetails(row: PhotoDetailsRow): PhotoDetails {
  return {
    capturedAt: row.CAPTURED_AT,
    deviceTime: row.DEVICE_TIME,
    receivedAt: row.RECEIVED_AT,
    latitude: row.LATITUDE,
    longitude: row.LONGITUDE,
    accuracyM: row.ACCURACY_M,
  };
}

export interface PhotoToCheck {
  id: number;
  issueId: number;
  sha256: string;
  selected: Location;
  device: Location | null;
  accuracyM: number | null;
}

export async function findPhotoToCheck(
  connection: Connection,
  id: number,
): Promise<PhotoToCheck | undefined> {
  const [row] = await queryOn<{
    ID: number;
    ISSUE_ID: number;
    SHA256: string;
    SELECTED_LATITUDE: number;
    SELECTED_LONGITUDE: number;
    LATITUDE: number | null;
    LONGITUDE: number | null;
    ACCURACY_M: number | null;
  }>(
    connection,
    `SELECT p.id, p.issue_id, p.sha256, i.latitude AS selected_latitude,
            i.longitude AS selected_longitude, p.latitude, p.longitude,
            p.accuracy_m
     FROM issue_photos p JOIN issues i ON i.id = p.issue_id
     WHERE p.id = :id`,
    { id },
  );
  return (
    row && {
      id: row.ID,
      issueId: row.ISSUE_ID,
      sha256: row.SHA256,
      selected: {
        latitude: row.SELECTED_LATITUDE,
        longitude: row.SELECTED_LONGITUDE,
      },
      device:
        row.LATITUDE === null || row.LONGITUDE === null
          ? null
          : { latitude: row.LATITUDE, longitude: row.LONGITUDE },
      accuracyM: row.ACCURACY_M,
    }
  );
}

// Only earlier photos count, so that the first report never gets the flag.
export async function findEarlierReportWithPhoto(
  connection: Connection,
  photo: PhotoToCheck,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ISSUE_ID: number }>(
    connection,
    `SELECT issue_id FROM issue_photos
     WHERE sha256 = :sha256 AND kind IN ('REPORT', 'REPLACED') AND id < :id
       AND issue_id <> :issue_id
     ORDER BY id FETCH FIRST 1 ROWS ONLY`,
    { sha256: photo.sha256, id: photo.id, issue_id: photo.issueId },
  );
  return row?.ISSUE_ID;
}

export async function readReportPhoto(
  issueId: number,
): Promise<{ content: Buffer; mimeType: string } | undefined> {
  const row = await readBlob<[Buffer, string]>(
    `SELECT content, mime_type FROM issue_photos
     WHERE issue_id = :issue_id AND kind = 'REPORT'`,
    { issue_id: issueId },
  );
  return row && { content: row[0], mimeType: row[1] };
}

export async function readReportThumbnail(
  issueId: number,
): Promise<Buffer | undefined> {
  const row = await readBlob<[Buffer]>(
    `SELECT thumbnail FROM issue_photos
     WHERE issue_id = :issue_id AND kind = 'REPORT'`,
    { issue_id: issueId },
  );
  return row?.[0];
}

export interface EvidencePhoto extends PhotoDetails {
  id: number;
  progressUpdateId: number | null;
  submissionId: number | null;
  inspectionId: number | null;
}

// The progress, repair and site photos of an issue, in the order they were sent.
export async function findEvidencePhotos(
  connection: Connection,
  issueId: number,
): Promise<EvidencePhoto[]> {
  const rows = await queryOn<
    PhotoDetailsRow & {
      ID: number;
      PROGRESS_UPDATE_ID: number | null;
      SUBMISSION_ID: number | null;
      INSPECTION_ID: number | null;
    }
  >(
    connection,
    `SELECT id, progress_update_id, submission_id, inspection_id,
            captured_at, device_time, received_at, latitude, longitude, accuracy_m
     FROM issue_photos
     WHERE issue_id = :issue_id AND kind IN ('PROGRESS', 'REPAIR', 'INSPECTION')
     ORDER BY id`,
    { issue_id: issueId },
  );
  return rows.map((row) => ({
    id: row.ID,
    progressUpdateId: row.PROGRESS_UPDATE_ID,
    submissionId: row.SUBMISSION_ID,
    inspectionId: row.INSPECTION_ID,
    ...toDetails(row),
  }));
}

export async function isPhotoHidden(
  officerId: number,
  issueId: number,
  photoId: number,
): Promise<boolean> {
  const rows = await query(
    `SELECT p.id FROM issue_photos p
     LEFT JOIN site_inspections v ON v.id = p.inspection_id
     WHERE p.id = :photo_id AND p.issue_id = :issue_id
       AND ${isHiddenSql("NVL(p.submission_id, v.submission_id)")}`,
    { photo_id: photoId, issue_id: issueId, officer_id: officerId },
  );
  return rows.length > 0;
}

// With an assignment id, only the photos of that job are found: those the
// contractor sent, the site photos that show what is left to do, and the photos
// of citizens that led to this job.
export async function readEvidencePhoto(
  issueId: number,
  photoId: number,
  size: "photo" | "thumbnail",
  assignmentId?: number,
): Promise<{ content: Buffer; mimeType: string } | undefined> {
  const row = await readBlob<[Buffer, string]>(
    `SELECT ${size === "photo" ? "p.content, p.mime_type" : "p.thumbnail, 'image/jpeg'"}
     FROM issue_photos p
     LEFT JOIN progress_updates u ON u.id = p.progress_update_id
     LEFT JOIN repair_submissions s ON s.id = p.submission_id
     LEFT JOIN site_inspections v ON v.id = p.inspection_id
     LEFT JOIN repair_submissions d ON d.decided_visit_id = v.id
     WHERE p.id = :photo_id AND p.issue_id = :issue_id
       AND p.kind IN ('REPLACED', 'INFO_ANSWER', 'PROGRESS', 'REPAIR', 'INSPECTION', 'FEEDBACK')
       AND (:assignment_id IS NULL
         OR u.assignment_id = :assignment_id OR s.assignment_id = :assignment_id
         OR (d.assignment_id = :assignment_id AND d.state = 'REJECTED'
             AND v.finding = 'PARTLY_REPAIRED')
         OR EXISTS (
           SELECT 1 FROM feedback_answers fa
           JOIN disputes fd ON fd.id = fa.dispute_id
           JOIN assignments fj ON fj.issue_id = fd.issue_id
                              AND fj.repair_round = fd.repair_round + 1
           WHERE fa.id = p.feedback_answer_id AND fj.id = :assignment_id
             AND fd.decision IN ('SAME_CONTRACTOR', 'NEW_ASSIGNMENT')))`,
    {
      photo_id: photoId,
      issue_id: issueId,
      assignment_id: assignmentId ?? null,
    },
  );
  return row && { content: row[0], mimeType: row[1] };
}

// The earlier photos of a report that the citizen replaced, oldest first.
export async function findReplacedPhotos(
  issueId: number,
): Promise<(PhotoDetails & { id: number })[]> {
  const rows = await query<PhotoDetailsRow & { ID: number }>(
    `SELECT id, captured_at, device_time, received_at, latitude, longitude, accuracy_m
     FROM issue_photos WHERE issue_id = :issue_id AND kind = 'REPLACED'
     ORDER BY id`,
    { issue_id: issueId },
  );
  return rows.map((row) => ({ id: row.ID, ...toDetails(row) }));
}

export async function findReportPhotoId(
  connection: Connection,
  issueId: number,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ID: number }>(
    connection,
    `SELECT id FROM issue_photos
     WHERE issue_id = :issue_id AND kind = 'REPORT'`,
    { issue_id: issueId },
  );
  return row?.ID;
}

export async function findPhotoKind(
  connection: Connection,
  photoId: number,
): Promise<PhotoKind | undefined> {
  const [row] = await queryOn<{ KIND: PhotoKind }>(
    connection,
    "SELECT kind FROM issue_photos WHERE id = :id",
    { id: photoId },
  );
  return row?.KIND;
}

export async function findPhotoIssue(
  connection: Connection,
  photoId: number,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ISSUE_ID: number }>(
    connection,
    "SELECT issue_id FROM issue_photos WHERE id = :id",
    { id: photoId },
  );
  return row?.ISSUE_ID;
}

// A replaced photo can never be public.
export async function markReplaced(
  connection: Connection,
  photoId: number,
): Promise<void> {
  await connection.execute(
    `UPDATE issue_photos
     SET kind = 'REPLACED', is_public = 0, public_copy = NULL
     WHERE id = :id`,
    { id: photoId },
  );
}

export interface PhotoForAi {
  issueId: number;
  kind: PhotoKind;
  // The repair it belongs to, also for a photo of the Officer.
  submissionId: number | null;
  inspectionId: number | null;
  content: Buffer;
}

export async function readPhotoForAi(
  photoId: number,
): Promise<PhotoForAi | undefined> {
  const row = await readBlob<
    [number, PhotoKind, number | null, number | null, Buffer]
  >(
    `SELECT p.issue_id, p.kind, NVL(p.submission_id, v.submission_id),
            p.inspection_id, p.content
     FROM issue_photos p LEFT JOIN site_inspections v ON v.id = p.inspection_id
     WHERE p.id = :id`,
    { id: photoId },
  );
  if (!row) {
    return undefined;
  }
  const [issueId, kind, submissionId, inspectionId, content] = row;
  return { issueId, kind, submissionId, inspectionId, content };
}
