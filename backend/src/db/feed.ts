import type { Connection } from "oracledb";
import { idList, queryOn } from "./pool";

// What a card needs besides the issue itself.
export interface CardFacts {
  isSupported: boolean;
  // Whether this citizen was asked about the repair.
  isAsked: boolean;
  assignedAt: Date | null;
  startedAt: Date | null;
  repairSentAt: Date | null;
  disputedAt: Date | null;
}

export async function findCardFacts(
  connection: Connection,
  issueIds: number[],
  citizenId: number,
): Promise<Map<number, CardFacts>> {
  if (issueIds.length === 0) {
    return new Map();
  }
  const ids = idList(issueIds);
  const rows = await queryOn<{
    ID: number;
    IS_SUPPORTED: number;
    IS_ASKED: number;
    ASSIGNED_AT: Date | null;
    STARTED_AT: Date | null;
    REPAIR_SENT_AT: Date | null;
    DISPUTED_AT: Date | null;
  }>(
    connection,
    `SELECT i.id, a.created_at AS assigned_at, a.started_at,
            (SELECT COUNT(*) FROM issue_supports s
             WHERE s.issue_id = i.id AND s.user_id = :citizen_id)
              AS is_supported,
            (SELECT COUNT(*) FROM feedback f
             WHERE f.issue_id = i.id AND f.user_id = :citizen_id
               AND f.repair_round = i.repair_round) AS is_asked,
            (SELECT MAX(r.created_at) FROM repair_submissions r
             WHERE r.issue_id = i.id AND r.state = 'SUBMITTED')
              AS repair_sent_at,
            (SELECT MAX(d.created_at) FROM disputes d
             WHERE d.issue_id = i.id AND d.decided_at IS NULL) AS disputed_at
     FROM issues i
     LEFT JOIN assignments a ON a.issue_id = i.id AND a.ended_at IS NULL
     WHERE i.id IN (${ids.sql})`,
    { ...ids.binds, citizen_id: citizenId },
  );
  return new Map(
    rows.map((row) => [
      row.ID,
      {
        isSupported: row.IS_SUPPORTED > 0,
        isAsked: row.IS_ASKED > 0,
        assignedAt: row.ASSIGNED_AT,
        startedAt: row.STARTED_AT,
        repairSentAt: row.REPAIR_SENT_AT,
        disputedAt: row.DISPUTED_AT,
      },
    ]),
  );
}
