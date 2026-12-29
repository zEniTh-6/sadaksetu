import oracledb, { type Connection } from "oracledb";
import { query } from "./pool";

export interface InfoRequest {
  id: number;
  question: string;
  answer: string | null;
  answeredAt: Date | null;
  createdAt: Date;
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
  issueId: number,
): Promise<InfoRequest[]> {
  const rows = await query<{
    ID: number;
    QUESTION: string;
    ANSWER: string | null;
    ANSWERED_AT: Date | null;
    CREATED_AT: Date;
  }>(
    `SELECT id, question, answer, answered_at, created_at FROM info_requests
     WHERE issue_id = :issue_id ORDER BY id`,
    { issue_id: issueId },
  );
  return rows.map((row) => ({
    id: row.ID,
    question: row.QUESTION,
    answer: row.ANSWER,
    answeredAt: row.ANSWERED_AT,
    createdAt: row.CREATED_AT,
  }));
}
