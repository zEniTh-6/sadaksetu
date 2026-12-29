import oracledb, { type Connection } from "oracledb";
import { query } from "./pool";

export type SystemFlag = "VALIDATION_PENDING" | "OUTSIDE_BOUNDARY";

export interface OpenFlag {
  type: string;
  reason: string;
  raisedAt: Date;
}

export async function insertSystemFlag(
  connection: Connection,
  issueId: number,
  type: SystemFlag,
  reason: string,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO issue_flags (issue_id, flag_type, raised_source, reason, created_at)
     VALUES (:issue_id, :flag_type, 'SYSTEM', :reason,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: issueId,
      flag_type: type,
      reason,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function findOpenFlags(issueId: number): Promise<OpenFlag[]> {
  const rows = await query<{
    FLAG_TYPE: string;
    REASON: string;
    CREATED_AT: Date;
  }>(
    `SELECT flag_type, reason, created_at FROM issue_flags
     WHERE issue_id = :issue_id AND cleared_at IS NULL ORDER BY id`,
    { issue_id: issueId },
  );
  return rows.map((row) => ({
    type: row.FLAG_TYPE,
    reason: row.REASON,
    raisedAt: row.CREATED_AT,
  }));
}
