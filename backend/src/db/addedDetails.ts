import oracledb, { type Connection } from "oracledb";
import { queryOn } from "./pool";

export type DetailDecision = "UNDONE" | "KEPT";

export interface AddedDetail {
  id: number;
  issueId: number;
  // Null for details after a rejection.
  infoRequestId: number | null;
  details: string;
  photoId: number | null;
  sentAt: Date;
  decision: DetailDecision | null;
  decisionReason: string | null;
  decidedAt: Date | null;
}

async function findDetails(
  connection: Connection,
  condition: string,
  binds: Record<string, number>,
): Promise<AddedDetail[]> {
  const rows = await queryOn<{
    ID: number;
    ISSUE_ID: number;
    INFO_REQUEST_ID: number | null;
    DETAILS: string;
    PHOTO_ID: number | null;
    CREATED_AT: Date;
    DECISION: DetailDecision | null;
    DECISION_REASON: string | null;
    DECIDED_AT: Date | null;
  }>(
    connection,
    `SELECT d.id, d.issue_id, d.info_request_id, d.details, d.created_at,
            d.decision, d.decision_reason, d.decided_at,
            (SELECT MAX(p.id) FROM issue_photos p
             WHERE p.added_detail_id = d.id) AS photo_id
     FROM added_details d WHERE ${condition} ORDER BY d.created_at, d.id`,
    binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    infoRequestId: row.INFO_REQUEST_ID,
    details: row.DETAILS,
    photoId: row.PHOTO_ID,
    sentAt: row.CREATED_AT,
    decision: row.DECISION,
    decisionReason: row.DECISION_REASON,
    decidedAt: row.DECIDED_AT,
  }));
}

export const findAddedDetails = (connection: Connection, issueId: number) =>
  findDetails(connection, "d.issue_id = :issue_id", { issue_id: issueId });

// Details of rejected reports that an Admin has not decided about, the longest
// wait first.
export const findDetailsToDecide = (connection: Connection) =>
  findDetails(
    connection,
    `d.info_request_id IS NULL AND d.decision IS NULL
       AND EXISTS (SELECT 1 FROM issues i
                   WHERE i.id = d.issue_id AND i.closure_type = 'REJECTED')`,
    {},
  );

export async function insertAddedDetail(
  connection: Connection,
  detail: {
    issueId: number;
    infoRequestId?: number;
    userId: number;
    details: string;
  },
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO added_details (issue_id, info_request_id, user_id, details,
                                created_at)
     VALUES (:issue_id, :info_request_id, :user_id, :details,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: detail.issueId,
      info_request_id: {
        val: detail.infoRequestId ?? null,
        type: oracledb.NUMBER,
      },
      user_id: detail.userId,
      details: detail.details,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function decideDetail(
  connection: Connection,
  id: number,
  decision: DetailDecision,
  adminId: number,
  reason: string,
): Promise<void> {
  await connection.execute(
    `UPDATE added_details
     SET decision = :decision, decision_reason = :reason,
         decided_by = :admin_id, decided_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id, decision, reason, admin_id: adminId },
  );
}
