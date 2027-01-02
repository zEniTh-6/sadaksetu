import oracledb, { type Connection } from "oracledb";
import type { Finding } from "../domain/repairDecision";
import type { SubmissionState } from "./evidence";
import { idList, query, queryOn, readBlob } from "./pool";

// Photos p that may become public at all: of the report, of a repair that was
// not rejected, and of a visit that found it repaired.
const CAN_BE_PUBLIC = `(p.kind = 'REPORT'
  OR (p.kind = 'REPAIR' AND EXISTS (
        SELECT 1 FROM repair_submissions ps
        WHERE ps.id = p.submission_id AND ps.state <> 'REJECTED'))
  OR (p.kind = 'INSPECTION' AND EXISTS (
        SELECT 1 FROM site_inspections pv
        JOIN repair_submissions ps ON ps.id = pv.submission_id
        WHERE pv.id = p.inspection_id AND pv.finding = 'REPAIRED'
          AND ps.state <> 'REJECTED')))`;

// A photo of a repair that an Admin approved.
function isOfApprovedRepair(condition: string): string {
  return `EXISTS (
    SELECT 1 FROM repair_submissions ps
    WHERE ps.state = 'APPROVED' AND ${condition}
      AND (ps.id = p.submission_id
           OR ps.id = (SELECT pv.submission_id FROM site_inspections pv
                       WHERE pv.id = p.inspection_id)))`;
}

const IS_MARKED = `p.is_public = 1 AND ${CAN_BE_PUBLIC}`;

// The after photos p of an issue i that is resolved now.
const IS_AFTER = `p.kind <> 'REPORT' AND i.status = 'RESOLVED'
  AND ${isOfApprovedRepair("ps.repair_round = i.repair_round")}`;

// For issues i that are resolved and have no public photo of the repair.
export const NEEDS_AFTER_PHOTO = `i.status = 'RESOLVED'
  AND i.closure_type IS NULL
  AND NOT EXISTS (SELECT 1 FROM issue_photos p
                  WHERE p.issue_id = i.id AND ${IS_MARKED} AND ${IS_AFTER})`;

// What citizens can see at this moment, for photos p of issues i.
const IS_VISIBLE = `i.status <> 'REPORTED' AND i.closure_type IS NULL
  AND ${IS_MARKED} AND (p.kind = 'REPORT' OR (${IS_AFTER}))`;

export type ComparedPhoto = "before" | "after";

// The first public photo of each kind, for the cards of the feed.
export async function findPublicPhotos(
  connection: Connection,
  issueIds: number[],
): Promise<Map<number, Partial<Record<ComparedPhoto, number>>>> {
  if (issueIds.length === 0) {
    return new Map();
  }
  const ids = idList(issueIds);
  const rows = await queryOn<{ ID: number; ISSUE_ID: number; KIND: string }>(
    connection,
    `SELECT p.id, p.issue_id, p.kind
     FROM issue_photos p JOIN issues i ON i.id = p.issue_id
     WHERE p.issue_id IN (${ids.sql}) AND ${IS_VISIBLE}
     ORDER BY p.id`,
    ids.binds,
  );
  const photos = new Map<number, Partial<Record<ComparedPhoto, number>>>();
  for (const { ID, ISSUE_ID, KIND } of rows) {
    const which = KIND === "REPORT" ? "before" : "after";
    photos.set(ISSUE_ID, { [which]: ID, ...photos.get(ISSUE_ID) });
  }
  return photos;
}

// For the people who were asked about one approved repair.
export async function findPublicPhotoOf(
  connection: Connection,
  issueId: number,
  submissionId: number,
  which: ComparedPhoto,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ID: number }>(
    connection,
    `SELECT p.id FROM issue_photos p
     WHERE p.issue_id = :issue_id AND ${IS_MARKED}
       AND ${
         which === "before"
           ? "p.kind = 'REPORT' AND :submission_id IS NOT NULL"
           : `p.kind <> 'REPORT' AND ${isOfApprovedRepair("ps.id = :submission_id")}`
       }
     ORDER BY p.id FETCH FIRST 1 ROWS ONLY`,
    { issue_id: issueId, submission_id: submissionId },
  );
  return row?.ID;
}

// Checks everything again, because the mark may be gone by now.
export async function readPublicPhoto(
  issueId: number,
  photoId: number,
): Promise<Buffer | undefined> {
  const row = await readBlob<[Buffer]>(
    `SELECT p.public_copy
     FROM issue_photos p JOIN issues i ON i.id = p.issue_id
     WHERE p.id = :photo_id AND p.issue_id = :issue_id AND ${IS_VISIBLE}`,
    { photo_id: photoId, issue_id: issueId },
  );
  return row?.[0];
}

export async function readPublicCopy(
  photoId: number,
): Promise<Buffer | undefined> {
  const row = await readBlob<[Buffer]>(
    `SELECT p.public_copy FROM issue_photos p
     WHERE p.id = :photo_id AND ${IS_MARKED}`,
    { photo_id: photoId },
  );
  return row?.[0];
}

// Whether each photo is public. Photos that can never be are left out.
export async function findPublicMarks(
  connection: Connection,
  issueId: number,
): Promise<Map<number, boolean>> {
  const rows = await queryOn<{ ID: number; IS_PUBLIC: number }>(
    connection,
    `SELECT p.id, p.is_public FROM issue_photos p
     WHERE p.issue_id = :issue_id AND ${CAN_BE_PUBLIC}`,
    { issue_id: issueId },
  );
  return new Map(rows.map((row) => [row.ID, row.IS_PUBLIC === 1]));
}

export interface VisiblePhoto {
  id: number;
  issueId: number;
  kind: PhotoToMark["kind"];
  description: string | null;
}

// The newest photos first.
export async function findVisiblePhotos(
  offset: number,
  limit: number,
): Promise<{ photos: VisiblePhoto[]; total: number }> {
  const from = `FROM issue_photos p JOIN issues i ON i.id = p.issue_id
     WHERE ${IS_VISIBLE}`;
  const rows = await query<{
    ID: number;
    ISSUE_ID: number;
    KIND: VisiblePhoto["kind"];
    DESCRIPTION: string;
  }>(
    `SELECT p.id, p.issue_id, p.kind, i.description ${from}
     ORDER BY p.id DESC
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { first: offset, page_size: limit },
  );
  const [{ TOTAL }] = await query<{ TOTAL: number }>(
    `SELECT COUNT(*) AS total ${from}`,
  );
  return {
    photos: rows.map((row) => ({
      id: row.ID,
      issueId: row.ISSUE_ID,
      kind: row.KIND,
      description: row.DESCRIPTION,
    })),
    total: TOTAL,
  };
}

export interface PhotoToMark {
  kind: "REPORT" | "REPAIR" | "INSPECTION";
  isPublic: boolean;
  // Both null for the photo of the report.
  submissionState: SubmissionState | null;
  finding: Finding | null;
}

// The photos of citizens and the daily photos are never found.
export async function findPhotoToMark(
  connection: Connection,
  issueId: number,
  photoId: number,
): Promise<PhotoToMark | undefined> {
  const [row] = await queryOn<{
    KIND: PhotoToMark["kind"];
    IS_PUBLIC: number;
    STATE: SubmissionState | null;
    FINDING: Finding | null;
  }>(
    connection,
    `SELECT p.kind, p.is_public, s.state, v.finding FROM issue_photos p
     LEFT JOIN site_inspections v ON v.id = p.inspection_id
     LEFT JOIN repair_submissions s ON s.id = NVL(p.submission_id, v.submission_id)
     WHERE p.id = :photo_id AND p.issue_id = :issue_id
       AND (p.kind = 'REPORT'
            OR (p.kind IN ('REPAIR', 'INSPECTION') AND s.id IS NOT NULL))`,
    { photo_id: photoId, issue_id: issueId },
  );
  return (
    row && {
      kind: row.KIND,
      isPublic: row.IS_PUBLIC === 1,
      submissionState: row.STATE,
      finding: row.FINDING,
    }
  );
}

// Without a copy the photo is not public any more.
export async function setPublicCopy(
  connection: Connection,
  photoId: number,
  copy: Buffer | null,
): Promise<void> {
  await connection.execute(
    `UPDATE issue_photos SET is_public = :is_public, public_copy = :copy
     WHERE id = :id`,
    {
      id: photoId,
      is_public: copy ? 1 : 0,
      copy: { val: copy, type: oracledb.DB_TYPE_BLOB },
    },
  );
}

export async function findPhotoContent(
  issueId: number,
  photoId: number,
): Promise<Buffer | undefined> {
  const row = await readBlob<[Buffer]>(
    "SELECT content FROM issue_photos WHERE id = :id AND issue_id = :issue_id",
    { id: photoId, issue_id: issueId },
  );
  return row?.[0];
}
