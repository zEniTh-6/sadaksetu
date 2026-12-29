import oracledb, { type Connection } from "oracledb";
import { query, withConnection } from "./pool";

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
