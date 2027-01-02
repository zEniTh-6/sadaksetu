import oracledb, { type Connection } from "oracledb";
import type { SupportEvidence } from "../domain/priority";
import { idList, query, queryOn } from "./pool";

const DAY_MS = 24 * 60 * 60 * 1000;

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

export async function hasSupport(
  connection: Connection,
  issueId: number,
  userId: number,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM issue_supports
     WHERE issue_id = :issue_id AND user_id = :user_id`,
    { issue_id: issueId, user_id: userId },
  );
  return rows.length > 0;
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

// Everyone who reported or supported the issues or their linked duplicates.
// A person counts once, from the first time.
export async function findSupportEvidence(
  connection: Connection,
  issueIds: number[],
  newAccountDays: number,
): Promise<Map<number, SupportEvidence>> {
  if (issueIds.length === 0) {
    return new Map();
  }
  const ids = idList(issueIds);
  const rows = await queryOn<{
    MAIN_ID: number;
    PEOPLE: number;
    NEW_ACCOUNTS: number;
    FIRST_AT: Date | null;
    LAST_AT: Date | null;
  }>(
    connection,
    `WITH linked AS (
       SELECT id AS main_id, id AS issue_id FROM issues
       WHERE id IN (${ids.sql})
       UNION ALL
       SELECT main_issue_id, issue_id FROM issue_links
       WHERE main_issue_id IN (${ids.sql})
         AND link_type = 'DUPLICATE' AND state = 'CONFIRMED'
     ), involved AS (
       SELECT l.main_id, i.reporter_id AS user_id, i.created_at
       FROM linked l JOIN issues i ON i.id = l.issue_id
       UNION ALL
       SELECT l.main_id, s.user_id, s.created_at
       FROM linked l JOIN issue_supports s ON s.issue_id = l.issue_id
     ), people AS (
       SELECT p.main_id, p.user_id, MIN(p.created_at) AS first_at,
              CASE WHEN MIN(p.created_at) < MIN(u.created_at)
                        + NUMTODSINTERVAL(:new_days, 'DAY')
                   THEN 1 ELSE 0 END AS is_new
       FROM involved p JOIN users u ON u.id = p.user_id
       GROUP BY p.main_id, p.user_id
     )
     SELECT main_id, COUNT(*) AS people, SUM(is_new) AS new_accounts,
            MIN(CASE WHEN is_new = 0 THEN first_at END) AS first_at,
            MAX(CASE WHEN is_new = 0 THEN first_at END) AS last_at
     FROM people GROUP BY main_id`,
    { ...ids.binds, new_days: newAccountDays },
  );
  return new Map(
    rows.map((row) => [
      row.MAIN_ID,
      {
        people: row.PEOPLE,
        newAccounts: row.NEW_ACCOUNTS,
        spreadDays:
          row.FIRST_AT && row.LAST_AT
            ? (row.LAST_AT.getTime() - row.FIRST_AT.getTime()) / DAY_MS
            : 0,
      },
    ]),
  );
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

export async function findSupporters(
  connection: Connection,
  issueId: number,
): Promise<number[]> {
  const rows = await queryOn<{ USER_ID: number }>(
    connection,
    "SELECT user_id FROM issue_supports WHERE issue_id = :issue_id",
    { issue_id: issueId },
  );
  return rows.map((row) => row.USER_ID);
}
