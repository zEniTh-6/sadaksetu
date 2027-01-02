import oracledb, { type BindParameter, type Connection } from "oracledb";
import type {
  CheckFacts,
  CheckFinding,
  CheckReason,
  ProblemSize,
} from "../domain/siteCheck";
import { idList, queryOn } from "./pool";

export interface SiteCheck extends CheckFacts {
  id: number;
  issueId: number;
  reason: CheckReason;
  note: string | null;
  requestedBy: { id: number; fullName: string };
  requestedAt: Date;
  cancelReason: string | null;
}

async function findChecks(
  connection: Connection,
  condition: string,
  binds: Record<string, BindParameter | number>,
): Promise<SiteCheck[]> {
  const rows = await queryOn<{
    ID: number;
    ISSUE_ID: number;
    REASON_CODE: CheckReason;
    NOTE: string | null;
    REQUESTED_BY: number;
    FULL_NAME: string;
    FINISHED_AT: Date | null;
    CANCELLED_AT: Date | null;
    CANCEL_REASON: string | null;
    CREATED_AT: Date;
  }>(
    connection,
    `SELECT c.id, c.issue_id, c.reason_code, c.note, c.requested_by,
            u.full_name, c.finished_at, c.cancelled_at, c.cancel_reason,
            c.created_at
     FROM site_checks c JOIN users u ON u.id = c.requested_by
     WHERE ${condition} ORDER BY c.created_at, c.id`,
    binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    reason: row.REASON_CODE,
    note: row.NOTE,
    requestedBy: { id: row.REQUESTED_BY, fullName: row.FULL_NAME },
    requestedAt: row.CREATED_AT,
    finishedAt: row.FINISHED_AT,
    cancelledAt: row.CANCELLED_AT,
    cancelReason: row.CANCEL_REASON,
  }));
}

const IS_OPEN = "c.finished_at IS NULL AND c.cancelled_at IS NULL";

export const findOpenChecks = (connection: Connection) =>
  findChecks(connection, IS_OPEN, {});

export async function findOpenCheckOf(
  connection: Connection,
  issueId: number,
): Promise<SiteCheck | undefined> {
  const [check] = await findChecks(
    connection,
    `c.issue_id = :issue_id AND ${IS_OPEN}`,
    { issue_id: issueId },
  );
  return check;
}

export async function findSiteCheck(
  connection: Connection,
  id: number,
): Promise<SiteCheck | undefined> {
  return (await findChecks(connection, "c.id = :id", { id }))[0];
}

export async function findChecksOfIssues(
  connection: Connection,
  issueIds: number[],
): Promise<SiteCheck[]> {
  if (issueIds.length === 0) {
    return [];
  }
  const ids = idList(issueIds);
  return findChecks(connection, `c.issue_id IN (${ids.sql})`, ids.binds);
}

export async function insertSiteCheck(
  connection: Connection,
  check: {
    issueId: number;
    reason: CheckReason;
    note?: string;
    requestedBy: number;
  },
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO site_checks (issue_id, reason_code, note, requested_by,
                              created_at)
     VALUES (:issue_id, :reason_code, :note, :requested_by,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: check.issueId,
      reason_code: check.reason,
      note: check.note ?? null,
      requested_by: check.requestedBy,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function finishSiteCheck(
  connection: Connection,
  id: number,
): Promise<void> {
  await connection.execute(
    `UPDATE site_checks SET finished_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id },
  );
}

export async function cancelSiteCheck(
  connection: Connection,
  id: number,
  reason: string,
): Promise<void> {
  await connection.execute(
    `UPDATE site_checks
     SET cancelled_at = SYSTIMESTAMP AT TIME ZONE 'UTC', cancel_reason = :reason
     WHERE id = :id`,
    { id, reason },
  );
}

export interface CheckVisit {
  id: number;
  siteCheckId: number;
  officerId: number;
  officerName: string;
  finding: CheckFinding | null;
  size: ProblemSize | null;
  notes: string | null;
  isFarAway: boolean;
  isLocationMissing: boolean;
  startedAt: Date;
  finishedAt: Date | null;
}

export async function findCheckVisits(
  connection: Connection,
  siteCheckIds: number[],
): Promise<CheckVisit[]> {
  if (siteCheckIds.length === 0) {
    return [];
  }
  const ids = idList(siteCheckIds);
  const rows = await queryOn<{
    ID: number;
    SITE_CHECK_ID: number;
    OFFICER_ID: number;
    FULL_NAME: string;
    FINDING: CheckFinding | null;
    PROBLEM_SIZE: ProblemSize | null;
    NOTES: string | null;
    IS_FAR_AWAY: number;
    IS_LOCATION_MISSING: number;
    CREATED_AT: Date;
    FINISHED_AT: Date | null;
  }>(
    connection,
    `SELECT v.id, v.site_check_id, v.officer_id, u.full_name, v.finding,
            v.problem_size, v.notes, v.is_far_away, v.is_location_missing,
            v.created_at, v.finished_at
     FROM site_inspections v JOIN users u ON u.id = v.officer_id
     WHERE v.site_check_id IN (${ids.sql}) ORDER BY v.id`,
    ids.binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    siteCheckId: row.SITE_CHECK_ID,
    officerId: row.OFFICER_ID,
    officerName: row.FULL_NAME,
    finding: row.FINDING,
    size: row.PROBLEM_SIZE,
    notes: row.NOTES,
    isFarAway: row.IS_FAR_AWAY === 1,
    isLocationMissing: row.IS_LOCATION_MISSING === 1,
    startedAt: row.CREATED_AT,
    finishedAt: row.FINISHED_AT,
  }));
}

export async function finishCheckVisit(
  connection: Connection,
  id: number,
  result: { finding: CheckFinding; size?: ProblemSize; notes?: string },
): Promise<void> {
  await connection.execute(
    `UPDATE site_inspections
     SET finding = :finding, problem_size = :problem_size, notes = :notes,
         finished_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    {
      id,
      finding: result.finding,
      problem_size: result.size ?? null,
      notes: result.notes ?? null,
    },
  );
}
