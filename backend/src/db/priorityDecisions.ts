import oracledb, { type Connection } from "oracledb";
import type { Priority, PrioritySuggestion } from "../domain/priority";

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
