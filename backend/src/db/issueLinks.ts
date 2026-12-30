import type { Connection } from "oracledb";
import { query, queryOn } from "./pool";

// The worker may already have suggested this link.
export async function confirmDuplicateLink(
  connection: Connection,
  link: {
    issueId: number;
    mainIssueId: number;
    distanceM: number;
    decidedBy: number;
    reason: string;
  },
): Promise<void> {
  await connection.execute(
    `MERGE INTO issue_links l
     USING (SELECT :issue_id AS issue_id, :main_issue_id AS main_issue_id
            FROM dual) n
     ON (l.issue_id = n.issue_id AND l.main_issue_id = n.main_issue_id
         AND l.link_type = 'DUPLICATE')
     WHEN MATCHED THEN UPDATE SET
       l.state = 'CONFIRMED', l.distance_m = :distance_m,
       l.decided_by = :decided_by, l.reason = :reason,
       l.decided_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHEN NOT MATCHED THEN INSERT
       (issue_id, main_issue_id, link_type, state, distance_m, decided_by,
        reason, decided_at, created_at)
     VALUES (n.issue_id, n.main_issue_id, 'DUPLICATE', 'CONFIRMED',
             :distance_m, :decided_by, :reason,
             SYSTIMESTAMP AT TIME ZONE 'UTC', SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      issue_id: link.issueId,
      main_issue_id: link.mainIssueId,
      distance_m: link.distanceM,
      decided_by: link.decidedBy,
      reason: link.reason,
    },
  );
}

export async function hasDuplicates(
  connection: Connection,
  mainIssueId: number,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM issue_links
     WHERE main_issue_id = :main_issue_id
       AND link_type = 'DUPLICATE' AND state = 'CONFIRMED'`,
    { main_issue_id: mainIssueId },
  );
  return rows.length > 0;
}

export async function findDuplicateLinks(
  issueId: number,
): Promise<{ duplicateOf: number | null; duplicates: number[] }> {
  const rows = await query<{ ISSUE_ID: number; MAIN_ISSUE_ID: number }>(
    `SELECT issue_id, main_issue_id FROM issue_links
     WHERE (issue_id = :id OR main_issue_id = :id)
       AND link_type = 'DUPLICATE' AND state = 'CONFIRMED'
     ORDER BY issue_id`,
    { id: issueId },
  );
  const own = rows.find((row) => row.ISSUE_ID === issueId);
  return {
    duplicateOf: own?.MAIN_ISSUE_ID ?? null,
    duplicates: rows
      .filter((row) => row.MAIN_ISSUE_ID === issueId)
      .map((row) => row.ISSUE_ID),
  };
}
