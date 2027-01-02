import oracledb, { type Connection } from "oracledb";
import type { Day } from "../domain/workingDays";
import { idList, query, queryOn } from "./pool";
import { isHiddenSql } from "./siteInspections";

export type SystemFlag =
  | "VALIDATION_PENDING"
  | "OUTSIDE_BOUNDARY"
  | "LOCATION_MISMATCH"
  | "PHOTO_REUSED"
  | "TIME_MISMATCH"
  | "SUSPICIOUS"
  | "MISSED_PROGRESS"
  | "REPAIR_MISMATCH"
  | "ESCALATED"
  | "DISPUTED"
  | "RECURRING"
  | AiFlag;

export type AiFlag = "AI_INVALID" | "AI_UNCERTAIN" | "DAMAGE_VISIBLE";

const AI_FLAGS: SystemFlag[] = ["AI_INVALID", "AI_UNCERTAIN", "DAMAGE_VISIBLE"];

export interface FlagSubject {
  relatedIssueId?: number;
  assignmentId?: number;
  progressUpdateId?: number;
  submissionId?: number;
  inspectionId?: number;
  workDate?: Day;
}

export interface OpenFlag {
  id: number;
  type: string;
  reason: string;
  relatedIssueId: number | null;
  submissionId: number | null;
  inspectionId: number | null;
  raisedAt: Date;
  confirmation: { reason: string; confirmedAt: Date } | null;
}

interface FlagRow {
  ID: number;
  ISSUE_ID: number;
  FLAG_TYPE: string;
  REASON: string;
  RELATED_ISSUE_ID: number | null;
  SUBMISSION_ID: number | null;
  INSPECTION_ID: number | null;
  CREATED_AT: Date;
  CONFIRMED_AT: Date | null;
  CONFIRM_REASON: string | null;
}

const SELECT_OPEN_FLAGS = `
  SELECT id, issue_id, flag_type, reason, related_issue_id, submission_id,
         inspection_id, created_at, confirmed_at, confirm_reason
  FROM issue_flags
  WHERE cleared_at IS NULL`;

function toOpenFlag(row: FlagRow): OpenFlag {
  return {
    id: row.ID,
    type: row.FLAG_TYPE,
    reason: row.REASON,
    relatedIssueId: row.RELATED_ISSUE_ID,
    submissionId: row.SUBMISSION_ID,
    inspectionId: row.INSPECTION_ID,
    raisedAt: row.CREATED_AT,
    confirmation: row.CONFIRMED_AT && {
      reason: row.CONFIRM_REASON!,
      confirmedAt: row.CONFIRMED_AT,
    },
  };
}

export async function insertSystemFlag(
  connection: Connection,
  issueId: number,
  type: SystemFlag,
  reason: string,
  subject: FlagSubject = {},
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO issue_flags (issue_id, flag_type, raised_source, reason,
                              related_issue_id, assignment_id,
                              progress_update_id, submission_id,
                              inspection_id, work_date, created_at)
     VALUES (:issue_id, :flag_type, :source, :reason, :related_issue_id,
             :assignment_id, :progress_update_id, :submission_id,
             :inspection_id, TO_DATE(:work_date, 'YYYY-MM-DD'), SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: issueId,
      flag_type: type,
      source: AI_FLAGS.includes(type) ? "AI" : "SYSTEM",
      reason,
      related_issue_id: numberBind(subject.relatedIssueId),
      assignment_id: numberBind(subject.assignmentId),
      progress_update_id: numberBind(subject.progressUpdateId),
      submission_id: numberBind(subject.submissionId),
      inspection_id: numberBind(subject.inspectionId),
      work_date: { val: subject.workDate ?? null, type: oracledb.STRING },
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

function numberBind(value: number | undefined) {
  return { val: value ?? null, type: oracledb.NUMBER };
}

// Flags about a job do not count: each one belongs to its own photo or day. With
// a photo, flags that were cleared before it was sent do not count either.
export async function hasSystemFlag(
  connection: Connection,
  issueId: number,
  type: SystemFlag,
  photoId?: number,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM issue_flags
     WHERE issue_id = :issue_id AND flag_type = :flag_type
       AND raised_source = 'SYSTEM' AND assignment_id IS NULL
       AND inspection_id IS NULL
       AND (:photo_id IS NULL OR cleared_at IS NULL
            OR cleared_at >= (SELECT p.created_at FROM issue_photos p
                              WHERE p.id = :photo_id))`,
    {
      issue_id: issueId,
      flag_type: type,
      photo_id: numberBind(photoId),
    },
  );
  return rows.length > 0;
}

// Does nothing when the issue already has an open flag of this type.
export async function insertUserFlag(
  connection: Connection,
  issueId: number,
  type: "PENDING_REVIEW",
  reason: string,
  raisedBy: number,
): Promise<void> {
  await connection.execute(
    `INSERT INTO issue_flags (issue_id, flag_type, raised_source, raised_by,
                              reason, created_at)
     SELECT :issue_id, :flag_type, 'USER', :raised_by,
            :reason, SYSTIMESTAMP AT TIME ZONE 'UTC'
     FROM dual
     WHERE NOT EXISTS (SELECT 1 FROM issue_flags
                       WHERE issue_id = :issue_id AND flag_type = :flag_type
                         AND cleared_at IS NULL)`,
    {
      issue_id: issueId,
      flag_type: type,
      raised_by: raisedBy,
      reason,
    },
  );
}

// Leaves out the flags about a repair that is still hidden from the Officer.
// Without an Officer, all open flags are returned.
export async function findOpenFlags(
  issueIds: number[],
  officerId?: number,
): Promise<Map<number, OpenFlag[]>> {
  const flags = new Map<number, OpenFlag[]>(issueIds.map((id) => [id, []]));
  if (issueIds.length === 0) {
    return flags;
  }
  const ids = idList(issueIds);
  const rows = await query<FlagRow>(
    `${SELECT_OPEN_FLAGS} AND issue_id IN (${ids.sql})
       ${officerId === undefined ? "" : `AND NOT ${isHiddenSql("issue_flags.submission_id")}`}
     ORDER BY id`,
    officerId === undefined
      ? ids.binds
      : { ...ids.binds, officer_id: officerId },
  );
  for (const row of rows) {
    flags.get(row.ISSUE_ID)!.push(toOpenFlag(row));
  }
  return flags;
}

export async function findIssuesWithOpenFlag(
  connection: Connection,
  issueIds: number[],
  type: "RECURRING",
): Promise<Set<number>> {
  if (issueIds.length === 0) {
    return new Set();
  }
  const ids = idList(issueIds);
  const rows = await queryOn<{ ISSUE_ID: number }>(
    connection,
    `SELECT issue_id FROM issue_flags
     WHERE issue_id IN (${ids.sql}) AND flag_type = :flag_type
       AND cleared_at IS NULL`,
    { ...ids.binds, flag_type: type },
  );
  return new Set(rows.map((row) => row.ISSUE_ID));
}

export async function lockOpenFlag(
  connection: Connection,
  issueId: number,
  flagId: number,
  officerId: number,
): Promise<OpenFlag | undefined> {
  const [row] = await queryOn<FlagRow>(
    connection,
    `${SELECT_OPEN_FLAGS} AND id = :id AND issue_id = :issue_id
       AND NOT ${isHiddenSql("issue_flags.submission_id")} FOR UPDATE`,
    { id: flagId, issue_id: issueId, officer_id: officerId },
  );
  return row && toOpenFlag(row);
}

export async function clearFlag(
  connection: Connection,
  flagId: number,
  userId: number,
  reason: string,
): Promise<void> {
  await connection.execute(
    `UPDATE issue_flags
     SET cleared_source = 'USER', cleared_by = :user_id, clear_reason = :reason,
         cleared_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id: flagId, user_id: userId, reason },
  );
}

export async function confirmFlag(
  connection: Connection,
  flagId: number,
  userId: number,
  reason: string,
): Promise<void> {
  await connection.execute(
    `UPDATE issue_flags
     SET confirmed_by = :user_id, confirm_reason = :reason,
         confirmed_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id: flagId, user_id: userId, reason },
  );
}

export async function hasMissedProgressFlag(
  connection: Connection,
  assignmentId: number,
  day: Day,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM issue_flags
     WHERE assignment_id = :assignment_id AND flag_type = 'MISSED_PROGRESS'
       AND work_date = TO_DATE(:day, 'YYYY-MM-DD')`,
    { assignment_id: assignmentId, day },
  );
  return rows.length > 0;
}

export async function findOpenMissedProgress(
  connection: Connection,
  assignmentId: number,
  day: Day,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ID: number }>(
    connection,
    `SELECT id FROM issue_flags
     WHERE assignment_id = :assignment_id AND flag_type = 'MISSED_PROGRESS'
       AND work_date = TO_DATE(:day, 'YYYY-MM-DD') AND cleared_at IS NULL`,
    { assignment_id: assignmentId, day },
  );
  return row?.ID;
}

export async function clearFlagBySystem(
  connection: Connection,
  flagId: number,
  reason: string,
): Promise<void> {
  await connection.execute(
    `UPDATE issue_flags
     SET cleared_source = 'SYSTEM', clear_reason = :reason,
         cleared_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id: flagId, reason },
  );
}

// The time of the alert for each job that is escalated now.
export async function findEscalations(
  connection: Connection,
): Promise<Map<number, Date>> {
  const rows = await queryOn<{ ASSIGNMENT_ID: number; CREATED_AT: Date }>(
    connection,
    `SELECT assignment_id, created_at FROM issue_flags
     WHERE flag_type = 'ESCALATED' AND cleared_at IS NULL
       AND assignment_id IS NOT NULL`,
    {},
  );
  return new Map(rows.map((row) => [row.ASSIGNMENT_ID, row.CREATED_AT]));
}

export async function findOpenEscalation(
  connection: Connection,
  assignmentId: number,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ID: number }>(
    connection,
    `SELECT id FROM issue_flags
     WHERE assignment_id = :assignment_id AND flag_type = 'ESCALATED'
       AND cleared_at IS NULL`,
    { assignment_id: assignmentId },
  );
  return row?.ID;
}

export async function findOpenDisputeFlag(
  connection: Connection,
  issueId: number,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ID: number }>(
    connection,
    `SELECT id FROM issue_flags
     WHERE issue_id = :issue_id AND flag_type = 'DISPUTED'
       AND cleared_at IS NULL`,
    { issue_id: issueId },
  );
  return row?.ID;
}

export async function findOpenRepairMismatch(
  connection: Connection,
  submissionId: number,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ID: number }>(
    connection,
    `SELECT id FROM issue_flags
     WHERE submission_id = :submission_id AND flag_type = 'REPAIR_MISMATCH'
       AND cleared_at IS NULL`,
    { submission_id: submissionId },
  );
  return row?.ID;
}

// A flag about the report itself, not about a job.
export async function findOpenReportFlag(
  connection: Connection,
  issueId: number,
  type: SystemFlag | "PENDING_REVIEW",
): Promise<number | undefined> {
  const [row] = await queryOn<{ ID: number }>(
    connection,
    `SELECT id FROM issue_flags
     WHERE issue_id = :issue_id AND flag_type = :flag_type
       AND assignment_id IS NULL AND inspection_id IS NULL
       AND cleared_at IS NULL`,
    { issue_id: issueId, flag_type: type },
  );
  return row?.ID;
}

// Also finds a flag that was cleared, so that the next photo does not raise it
// again.
export async function hasJobFlag(
  connection: Connection,
  type: SystemFlag,
  { submissionId, inspectionId }: FlagSubject,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM issue_flags
     WHERE flag_type = :flag_type AND NVL(submission_id, 0) = :submission_id
       AND NVL(inspection_id, 0) = :inspection_id`,
    {
      flag_type: type,
      submission_id: submissionId ?? 0,
      inspection_id: inspectionId ?? 0,
    },
  );
  return rows.length > 0;
}

export async function findOpenDamageFlags(
  connection: Connection,
  submissionId: number,
): Promise<number[]> {
  const rows = await queryOn<{ ID: number }>(
    connection,
    `SELECT id FROM issue_flags
     WHERE submission_id = :submission_id AND flag_type = 'DAMAGE_VISIBLE'
       AND cleared_at IS NULL ORDER BY id`,
    { submission_id: submissionId },
  );
  return rows.map((row) => row.ID);
}
