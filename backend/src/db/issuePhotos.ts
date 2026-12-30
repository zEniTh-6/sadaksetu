import oracledb, { type Connection } from "oracledb";
import type { Location } from "../domain/geo";
import { query, queryOn, withConnection } from "./pool";

export interface NewReportPhoto {
  issueId: number;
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

export interface ReportPhotoDetails {
  capturedAt: Date | null;
  deviceTime: Date | null;
  receivedAt: Date;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
}

function timeBind(value: Date | undefined) {
  return { val: value ?? null, type: oracledb.DB_TYPE_TIMESTAMP_TZ };
}

function numberBind(value: number | undefined) {
  return { val: value ?? null, type: oracledb.NUMBER };
}

export async function insertReportPhoto(
  connection: Connection,
  photo: NewReportPhoto,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO issue_photos (issue_id, kind, uploaded_by, content, thumbnail,
                               mime_type, size_bytes, sha256, captured_at,
                               device_time, received_at, latitude, longitude,
                               accuracy_m, created_at)
     VALUES (:issue_id, 'REPORT', :uploaded_by, :content, :thumbnail,
             :mime_type, :size_bytes, :sha256, :captured_at,
             :device_time, :received_at, :latitude, :longitude,
             :accuracy_m, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: photo.issueId,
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
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function findReportPhotoDetails(
  issueId: number,
): Promise<ReportPhotoDetails | undefined> {
  const [row] = await query<{
    CAPTURED_AT: Date | null;
    DEVICE_TIME: Date | null;
    RECEIVED_AT: Date;
    LATITUDE: number | null;
    LONGITUDE: number | null;
    ACCURACY_M: number | null;
  }>(
    `SELECT captured_at, device_time, received_at, latitude, longitude, accuracy_m
     FROM issue_photos WHERE issue_id = :issue_id AND kind = 'REPORT'`,
    { issue_id: issueId },
  );
  return (
    row && {
      capturedAt: row.CAPTURED_AT,
      deviceTime: row.DEVICE_TIME,
      receivedAt: row.RECEIVED_AT,
      latitude: row.LATITUDE,
      longitude: row.LONGITUDE,
      accuracyM: row.ACCURACY_M,
    }
  );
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
     WHERE sha256 = :sha256 AND kind = 'REPORT' AND id < :id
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
    issueId,
  );
  return row && { content: row[0], mimeType: row[1] };
}

export async function readReportThumbnail(
  issueId: number,
): Promise<Buffer | undefined> {
  const row = await readBlob<[Buffer]>(
    `SELECT thumbnail FROM issue_photos
     WHERE issue_id = :issue_id AND kind = 'REPORT'`,
    issueId,
  );
  return row?.[0];
}

async function readBlob<Row>(
  sql: string,
  issueId: number,
): Promise<Row | undefined> {
  return withConnection(async (connection) => {
    const result = await connection.execute<Row>(
      sql,
      { issue_id: issueId },
      {
        fetchTypeHandler: ({ dbType }) =>
          dbType === oracledb.DB_TYPE_BLOB
            ? { type: oracledb.BUFFER }
            : undefined,
      },
    );
    return result.rows?.[0];
  });
}
