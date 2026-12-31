import oracledb, { type Connection } from "oracledb";
import type { Priority, PrioritySuggestion } from "../domain/priority";
import { idList, queryOn } from "./pool";

export async function insertPriorityDecision(
  connection: Connection,
  decision: {
    issueId: number;
    suggestion: PrioritySuggestion;
    priority: Priority;
    reason?: string;
    decidedBy: number;
  },
): Promise<number> {
  const { suggestion } = decision;
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO priority_decisions (issue_id, suggested_priority, score,
                                     suggestion, priority, reason, decided_by,
                                     created_at)
     VALUES (:issue_id, :suggested_priority, :score,
             :suggestion, :priority, :reason, :decided_by,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: decision.issueId,
      suggested_priority: suggestion.priority,
      score: suggestion.score,
      suggestion: {
        val: JSON.stringify(suggestion),
        type: oracledb.DB_TYPE_CLOB,
      },
      priority: decision.priority,
      reason: decision.reason ?? null,
      decided_by: decision.decidedBy,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

// When the priority of each issue was last set.
export async function findPriorityTimes(
  connection: Connection,
  issueIds: number[],
): Promise<Map<number, Date>> {
  if (issueIds.length === 0) {
    return new Map();
  }
  const ids = idList(issueIds);
  const rows = await queryOn<{ ISSUE_ID: number; SET_AT: Date }>(
    connection,
    `SELECT issue_id, MAX(created_at) AS set_at FROM priority_decisions
     WHERE issue_id IN (${ids.sql}) GROUP BY issue_id`,
    ids.binds,
  );
  return new Map(rows.map((row) => [row.ISSUE_ID, row.SET_AT]));
}
