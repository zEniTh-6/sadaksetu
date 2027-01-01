import oracledb, { type Connection } from "oracledb";
import type { Finding, VisitFacts } from "../domain/repairDecision";
import { queryOn } from "./pool";

export interface RepairVisit extends VisitFacts {
  issueId: number;
  submissionId: number;
  officerId: number;
  officerName: string;
  differenceReason: string | null;
  notes: string | null;
  startedAt: Date;
}

interface VisitRow {
  ID: number;
  ISSUE_ID: number;
  SUBMISSION_ID: number;
  OFFICER_ID: number;
  FULL_NAME: string;
  FINDING: Finding | null;
  DIFFERENCE_REASON: string | null;
  NOTES: string | null;
  IS_FAR_AWAY: number;
  IS_LOCATION_MISSING: number;
  FINISHED_AT: Date | null;
  REVISIT_ASKED_AT: Date | null;
  REVISIT_REASON: string | null;
  CREATED_AT: Date;
}

async function findVisits(
  connection: Connection,
  condition: string,
  binds: Record<string, number>,
): Promise<RepairVisit[]> {
  const rows = await queryOn<VisitRow>(
    connection,
    `SELECT v.id, v.issue_id, v.submission_id, v.officer_id, u.full_name,
            v.finding, v.difference_reason, v.notes,
            v.is_far_away, v.is_location_missing, v.finished_at, v.created_at,
            v.revisit_asked_at, v.revisit_reason
     FROM site_inspections v JOIN users u ON u.id = v.officer_id
     WHERE v.inspection_type = 'REPAIR_VERIFY' AND ${condition}
     ORDER BY v.id`,
    binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    submissionId: row.SUBMISSION_ID,
    officerId: row.OFFICER_ID,
    officerName: row.FULL_NAME,
    finding: row.FINDING,
    differenceReason: row.DIFFERENCE_REASON,
    notes: row.NOTES,
    isFarAway: row.IS_FAR_AWAY === 1,
    isLocationMissing: row.IS_LOCATION_MISSING === 1,
    finishedAt: row.FINISHED_AT,
    revisitAskedAt: row.REVISIT_ASKED_AT,
    revisitReason: row.REVISIT_REASON,
    startedAt: row.CREATED_AT,
  }));
}

export function findIssueVisits(
  connection: Connection,
  issueId: number,
): Promise<RepairVisit[]> {
  return findVisits(connection, "v.issue_id = :issue_id", {
    issue_id: issueId,
  });
}

export function findSubmissionVisits(
  connection: Connection,
  submissionId: number,
): Promise<RepairVisit[]> {
  return findVisits(connection, "v.submission_id = :submission_id", {
    submission_id: submissionId,
  });
}

// The visits for all repairs that still wait for a decision.
export function findWaitingVisits(
  connection: Connection,
): Promise<RepairVisit[]> {
  return findVisits(
    connection,
    `v.submission_id IN
       (SELECT id FROM repair_submissions WHERE state = 'SUBMITTED')`,
    {},
  );
}

export async function findVisit(
  connection: Connection,
  id: number,
): Promise<RepairVisit | undefined> {
  const [visit] = await findVisits(connection, "v.id = :id", { id });
  return visit;
}

export async function insertVisit(
  connection: Connection,
  visit: { issueId: number; submissionId: number; officerId: number },
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO site_inspections (issue_id, inspection_type, submission_id,
                                   officer_id, is_far_away,
                                   is_location_missing, created_at)
     VALUES (:issue_id, 'REPAIR_VERIFY', :submission_id, :officer_id, 0, 0,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: visit.issueId,
      submission_id: visit.submissionId,
      officer_id: visit.officerId,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function markUncertainPlace(
  connection: Connection,
  id: number,
  column: "is_far_away" | "is_location_missing",
): Promise<void> {
  await connection.execute(
    `UPDATE site_inspections SET ${column} = 1 WHERE id = :id`,
    { id },
  );
}

export async function finishVisit(
  connection: Connection,
  id: number,
  result: {
    finding: Finding;
    differenceReason?: string;
    notes?: string;
  },
): Promise<void> {
  await connection.execute(
    `UPDATE site_inspections
     SET finding = :finding, difference_reason = :difference_reason,
         notes = :notes, finished_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    {
      id,
      finding: result.finding,
      difference_reason: result.differenceReason ?? null,
      notes: result.notes ?? null,
    },
  );
}

export async function askForRevisit(
  connection: Connection,
  id: number,
  adminId: number,
  reason: string,
): Promise<void> {
  await connection.execute(
    `UPDATE site_inspections
     SET revisit_reason = :reason, revisit_asked_by = :admin_id,
         revisit_asked_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id, admin_id: adminId, reason },
  );
}

// While a repair waits for a decision, an Officer sees nothing about it before
// their own site photo. Needs the bind officer_id. A visit always has a photo.
export function isHiddenSql(submissionId: string): string {
  return `EXISTS (
    SELECT 1 FROM repair_submissions hs
    WHERE hs.id = ${submissionId} AND hs.state = 'SUBMITTED'
      AND NOT EXISTS (SELECT 1 FROM site_inspections hv
                      WHERE hv.submission_id = hs.id
                        AND hv.officer_id = :officer_id))`;
}
