import oracledb, { type Connection } from "oracledb";
import type { DisputeDecision, ReinspectionFacts } from "../domain/disputes";
import { queryOn } from "./pool";

export interface Reinspection extends ReinspectionFacts {
  id: number;
  disputeId: number;
  reason: string;
}

export interface Dispute {
  id: number;
  issueId: number;
  repairRound: number;
  submissionId: number;
  // The Admin who approved the repair.
  approvedBy: number;
  openedAt: Date;
  decision: DisputeDecision | null;
  decisionReason: string | null;
  decidedAt: Date | null;
  decidedByName: string | null;
  reinspections: Reinspection[];
}

async function findDisputes(
  connection: Connection,
  condition: string,
  binds: Record<string, number>,
): Promise<Dispute[]> {
  const rows = await queryOn<{
    ID: number;
    ISSUE_ID: number;
    REPAIR_ROUND: number;
    SUBMISSION_ID: number;
    APPROVED_BY: number;
    CREATED_AT: Date;
    DECISION: DisputeDecision | null;
    DECISION_REASON: string | null;
    DECIDED_AT: Date | null;
    DECIDED_BY_NAME: string | null;
  }>(
    connection,
    `SELECT d.id, d.issue_id, d.repair_round, d.submission_id,
            s.decided_by AS approved_by, d.created_at, d.decision,
            d.decision_reason, d.decided_at, u.full_name AS decided_by_name
     FROM disputes d
     JOIN repair_submissions s ON s.id = d.submission_id
     LEFT JOIN users u ON u.id = d.decided_by
     WHERE ${condition} ORDER BY d.id`,
    binds,
  );
  const reinspections = await findReinspections(
    connection,
    `r.dispute_id IN (SELECT d.id FROM disputes d WHERE ${condition})`,
    binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    repairRound: row.REPAIR_ROUND,
    submissionId: row.SUBMISSION_ID,
    approvedBy: row.APPROVED_BY,
    openedAt: row.CREATED_AT,
    decision: row.DECISION,
    decisionReason: row.DECISION_REASON,
    decidedAt: row.DECIDED_AT,
    decidedByName: row.DECIDED_BY_NAME,
    reinspections: reinspections.filter(
      ({ disputeId }) => disputeId === row.ID,
    ),
  }));
}

async function findReinspections(
  connection: Connection,
  condition: string,
  binds: Record<string, number>,
): Promise<Reinspection[]> {
  const rows = await queryOn<{
    ID: number;
    DISPUTE_ID: number;
    REASON: string;
    CREATED_AT: Date;
    FINISHED_AT: Date | null;
    CANCELLED_AT: Date | null;
  }>(
    connection,
    `SELECT r.id, r.dispute_id, r.reason, r.created_at, r.finished_at,
            r.cancelled_at
     FROM reinspections r WHERE ${condition} ORDER BY r.id`,
    binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    disputeId: row.DISPUTE_ID,
    reason: row.REASON,
    askedAt: row.CREATED_AT,
    finishedAt: row.FINISHED_AT,
    cancelledAt: row.CANCELLED_AT,
  }));
}

export function findOpenDisputes(connection: Connection): Promise<Dispute[]> {
  return findDisputes(connection, "d.decided_at IS NULL", {});
}

export function findIssueDisputes(
  connection: Connection,
  issueId: number,
): Promise<Dispute[]> {
  return findDisputes(connection, "d.issue_id = :issue_id", {
    issue_id: issueId,
  });
}

// The last dispute of each issue, if it is decided. Latest decision first.
export async function findDecidedDisputes(
  connection: Connection,
  offset: number,
  limit: number,
): Promise<Dispute[]> {
  const disputes = await findDisputes(
    connection,
    `d.id IN (SELECT l.id FROM disputes l WHERE ${IS_LAST_AND_DECIDED}
              ORDER BY l.decided_at DESC, l.id DESC
              OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY)`,
    { first: offset, page_size: limit },
  );
  return disputes.sort(
    (a, b) => b.decidedAt!.getTime() - a.decidedAt!.getTime() || b.id - a.id,
  );
}

const IS_LAST_AND_DECIDED = `l.decided_at IS NOT NULL
  AND l.id = (SELECT MAX(m.id) FROM disputes m WHERE m.issue_id = l.issue_id)`;

export async function countDecidedDisputes(
  connection: Connection,
): Promise<number> {
  const [row] = await queryOn<{ TOTAL: number }>(
    connection,
    `SELECT COUNT(*) AS total FROM disputes l WHERE ${IS_LAST_AND_DECIDED}`,
    {},
  );
  return row.TOTAL;
}

export async function findDisputeOfReinspection(
  connection: Connection,
  reinspectionId: number,
): Promise<Dispute | undefined> {
  const [dispute] = await findDisputes(
    connection,
    `d.id = (SELECT x.dispute_id FROM reinspections x
             WHERE x.id = :reinspection_id)`,
    { reinspection_id: reinspectionId },
  );
  return dispute;
}

export async function insertDispute(
  connection: Connection,
  dispute: { issueId: number; repairRound: number; submissionId: number },
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO disputes (issue_id, repair_round, submission_id, created_at)
     VALUES (:issue_id, :repair_round, :submission_id,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: dispute.issueId,
      repair_round: dispute.repairRound,
      submission_id: dispute.submissionId,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function findDisputeById(
  connection: Connection,
  id: number,
): Promise<Dispute | undefined> {
  return (await findDisputes(connection, "d.id = :id", { id }))[0];
}

export async function decideDispute(
  connection: Connection,
  id: number,
  decision: DisputeDecision,
  adminId: number,
  reason: string,
): Promise<void> {
  await connection.execute(
    `UPDATE disputes
     SET decision = :decision, decision_reason = :reason,
         decided_by = :admin_id,
         decided_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id, decision, reason, admin_id: adminId },
  );
}

export async function insertReinspection(
  connection: Connection,
  disputeId: number,
  adminId: number,
  reason: string,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO reinspections (dispute_id, reason, asked_by, created_at)
     VALUES (:dispute_id, :reason, :admin_id, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      dispute_id: disputeId,
      reason,
      admin_id: adminId,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function endReinspection(
  connection: Connection,
  id: number,
  how: "finished_at" | "cancelled_at",
): Promise<void> {
  await connection.execute(
    `UPDATE reinspections SET ${how} = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id },
  );
}
