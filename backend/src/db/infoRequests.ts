import oracledb, { type Connection } from "oracledb";
import { idList, query } from "./pool";

export interface InfoRequest {
  id: number;
  issueId: number;
  requestedBy: number;
  question: string;
  answer: string | null;
  answeredAt: Date | null;
  photoId: number | null;
  askedAt: Date;
}

export async function insertInfoRequest(
  connection: Connection,
  issueId: number,
  requestedBy: number,
  question: string,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO info_requests (issue_id, requested_by, question, created_at)
     VALUES (:issue_id, :requested_by, :question,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: issueId,
      requested_by: requestedBy,
      question,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function findInfoRequests(
  issueIds: number[],
): Promise<InfoRequest[]> {
  if (issueIds.length === 0) {
    return [];
  }
  const ids = idList(issueIds);
  const rows = await query<{
    ID: number;
    ISSUE_ID: number;
    REQUESTED_BY: number;
    QUESTION: string;
    ANSWER: string | null;
    ANSWERED_AT: Date | null;
    PHOTO_ID: number | null;
    CREATED_AT: Date;
  }>(
    `SELECT r.id, r.issue_id, r.requested_by, r.question, r.created_at,
            d.details AS answer, d.created_at AS answered_at,
            (SELECT MAX(p.id) FROM issue_photos p
             WHERE p.added_detail_id = d.id) AS photo_id
     FROM info_requests r LEFT JOIN added_details d ON d.info_request_id = r.id
     WHERE r.issue_id IN (${ids.sql}) ORDER BY r.id`,
    ids.binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    requestedBy: row.REQUESTED_BY,
    question: row.QUESTION,
    answer: row.ANSWER,
    answeredAt: row.ANSWERED_AT,
    photoId: row.PHOTO_ID,
    askedAt: row.CREATED_AT,
  }));
}
