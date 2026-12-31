import oracledb, { type Connection } from "oracledb";
import type { Day } from "../domain/workingDays";
import { findEvidencePhotos, type EvidencePhoto } from "./issuePhotos";
import { queryOn } from "./pool";

export interface ProgressUpdate {
  id: number;
  assignmentId: number;
  workDate: Day;
  note: string | null;
  isLocationMissing: boolean;
  receivedAt: Date;
  photos: EvidencePhoto[];
}

export type SubmissionState = "SUBMITTED" | "APPROVED" | "REJECTED";

export interface RepairSubmission extends ProgressUpdate {
  state: SubmissionState;
  decidedAt: Date | null;
  decisionReason: string | null;
}

export interface Evidence {
  progressUpdates: ProgressUpdate[];
  submissions: RepairSubmission[];
}

interface ProgressRow {
  ID: number;
  ASSIGNMENT_ID: number;
  WORK_DATE: Day;
  NOTE: string | null;
  IS_LOCATION_MISSING: number;
  CREATED_AT: Date;
}

interface SubmissionRow extends ProgressRow {
  STATE: SubmissionState;
  DECIDED_AT: Date | null;
  DECISION_REASON: string | null;
}

// What contractors sent for an issue, oldest first. With an assignment id, only
// what belongs to that job.
export async function findEvidence(
  connection: Connection,
  issueId: number,
  assignmentId?: number,
): Promise<Evidence> {
  const binds = {
    issue_id: issueId,
    assignment_id: { val: assignmentId ?? null, type: oracledb.NUMBER },
  };
  const progress = await queryOn<ProgressRow>(
    connection,
    `SELECT u.id, u.assignment_id, TO_CHAR(u.work_date, 'YYYY-MM-DD') AS work_date,
            u.note, u.is_location_missing, u.created_at
     FROM progress_updates u JOIN assignments a ON a.id = u.assignment_id
     WHERE a.issue_id = :issue_id
       AND (:assignment_id IS NULL OR a.id = :assignment_id)
     ORDER BY u.id`,
    binds,
  );
  const submissions = await queryOn<SubmissionRow>(
    connection,
    `SELECT id, assignment_id, TO_CHAR(work_date, 'YYYY-MM-DD') AS work_date,
            note, is_location_missing, state, decided_at, decision_reason,
            created_at
     FROM repair_submissions
     WHERE issue_id = :issue_id
       AND (:assignment_id IS NULL OR assignment_id = :assignment_id)
     ORDER BY id`,
    binds,
  );
  const photos = await findEvidencePhotos(connection, issueId);
  return {
    progressUpdates: progress.map((row) => ({
      ...toEntry(row),
      photos: photos.filter((photo) => photo.progressUpdateId === row.ID),
    })),
    submissions: submissions.map((row) => ({
      ...toEntry(row),
      state: row.STATE,
      decidedAt: row.DECIDED_AT,
      decisionReason: row.DECISION_REASON,
      photos: photos.filter((photo) => photo.submissionId === row.ID),
    })),
  };
}

function toEntry(row: ProgressRow) {
  return {
    id: row.ID,
    assignmentId: row.ASSIGNMENT_ID,
    workDate: row.WORK_DATE,
    note: row.NOTE,
    isLocationMissing: row.IS_LOCATION_MISSING === 1,
    receivedAt: row.CREATED_AT,
  };
}

// A repair submission counts as the update of its day.
export async function hasEvidenceOn(
  connection: Connection,
  assignmentId: number,
  day: Day,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM progress_updates
     WHERE assignment_id = :assignment_id
       AND work_date = TO_DATE(:day, 'YYYY-MM-DD')
     UNION ALL
     SELECT id FROM repair_submissions
     WHERE assignment_id = :assignment_id
       AND work_date = TO_DATE(:day, 'YYYY-MM-DD')`,
    { assignment_id: assignmentId, day },
  );
  return rows.length > 0;
}

interface NewEvidence {
  assignmentId: number;
  workDate: Day;
  note?: string;
  isLocationMissing: boolean;
  userId: number;
}

export async function insertProgressUpdate(
  connection: Connection,
  update: NewEvidence,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO progress_updates (assignment_id, work_date, note,
                                   is_location_missing, created_by, created_at)
     VALUES (:assignment_id, TO_DATE(:work_date, 'YYYY-MM-DD'), :note,
             :is_location_missing, :user_id, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    evidenceBinds(update),
  );
  return result.outBinds!.id[0];
}

export async function insertSubmission(
  connection: Connection,
  submission: NewEvidence & { issueId: number; repairRound: number },
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO repair_submissions (issue_id, assignment_id, repair_round,
                                     work_date, state, note,
                                     is_location_missing, submitted_by,
                                     created_at)
     VALUES (:issue_id, :assignment_id, :repair_round,
             TO_DATE(:work_date, 'YYYY-MM-DD'), 'SUBMITTED', :note,
             :is_location_missing, :user_id, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      ...evidenceBinds(submission),
      issue_id: submission.issueId,
      repair_round: submission.repairRound,
    },
  );
  return result.outBinds!.id[0];
}

function evidenceBinds(evidence: NewEvidence) {
  return {
    assignment_id: evidence.assignmentId,
    work_date: evidence.workDate,
    note: evidence.note ?? null,
    is_location_missing: evidence.isLocationMissing ? 1 : 0,
    user_id: evidence.userId,
    id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
  };
}
