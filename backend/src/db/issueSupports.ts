import oracledb, { type Connection } from "oracledb";
import { idList, query } from "./pool";

export async function insertSupport(
  connection: Connection,
  issueId: number,
  userId: number,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO issue_supports (issue_id, user_id, created_at)
     VALUES (:issue_id, :user_id, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: issueId,
      user_id: userId,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export function isAlreadySupported(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.startsWith("ORA-00001") &&
    error.message.includes("ISSUE_SUPPORTS_UK")
  );
}

export interface SupportSignal {
  supportCount: number;
  distinctSupporters: number;
  firstSupportAt: Date | null;
  lastSupportAt: Date | null;
}

export async function findSupportSignals(
  issueIds: number[],
): Promise<Map<number, SupportSignal>> {
  const signals = new Map<number, SupportSignal>(
    issueIds.map((id) => [
      id,
      {
        supportCount: 0,
        distinctSupporters: 0,
        firstSupportAt: null,
        lastSupportAt: null,
      },
    ]),
  );
  if (issueIds.length === 0) {
    return signals;
  }
  const ids = idList(issueIds);
  const rows = await query<{
    ISSUE_ID: number;
    SUPPORTS: number;
    SUPPORTERS: number;
    FIRST_AT: Date;
    LAST_AT: Date;
  }>(
    `SELECT issue_id, COUNT(*) AS supports,
            COUNT(DISTINCT user_id) AS supporters,
            MIN(created_at) AS first_at, MAX(created_at) AS last_at
     FROM issue_supports WHERE issue_id IN (${ids.sql}) GROUP BY issue_id`,
    ids.binds,
  );
  for (const row of rows) {
    signals.set(row.ISSUE_ID, {
      supportCount: row.SUPPORTS,
      distinctSupporters: row.SUPPORTERS,
      firstSupportAt: row.FIRST_AT,
      lastSupportAt: row.LAST_AT,
    });
  }
  return signals;
}

// The reporter of the duplicate counts from the time of the report. Whoever
// reported or already supports the main issue is skipped.
export async function copySupports(
  connection: Connection,
  issueId: number,
  mainIssueId: number,
): Promise<number> {
  const result = await connection.execute(
    `INSERT INTO issue_supports (issue_id, user_id, from_issue_id, created_at)
     SELECT :main_issue_id, p.user_id, :issue_id, p.created_at
     FROM (SELECT reporter_id AS user_id, created_at
           FROM issues WHERE id = :issue_id
           UNION ALL
           SELECT user_id, created_at
           FROM issue_supports WHERE issue_id = :issue_id) p
     WHERE NOT EXISTS (SELECT 1 FROM issues m
                       WHERE m.id = :main_issue_id
                         AND m.reporter_id = p.user_id)
       AND NOT EXISTS (SELECT 1 FROM issue_supports s
                       WHERE s.issue_id = :main_issue_id
                         AND s.user_id = p.user_id)`,
    { issue_id: issueId, main_issue_id: mainIssueId },
  );
  return result.rowsAffected ?? 0;
}
