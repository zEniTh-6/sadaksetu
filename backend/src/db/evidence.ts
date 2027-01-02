import oracledb, { type Connection } from "oracledb";
import type { Box } from "../domain/geo";
import type { ApprovedRepairNear } from "../domain/recurrence";
import type { Day } from "../domain/workingDays";
import type { Finding } from "../domain/repairDecision";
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
  decidedBy: number | null;
  decidedAt: Date | null;
  decisionReason: string | null;
  // The visit that the decision is based on, and what was found there.
  decidedVisitId: number | null;
  decidedFinding: Finding | null;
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
  DECIDED_BY: number | null;
  DECIDED_AT: Date | null;
  DECISION_REASON: string | null;
  DECIDED_VISIT_ID: number | null;
  DECIDED_FINDING: Finding | null;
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
    `SELECT s.id, s.assignment_id, TO_CHAR(s.work_date, 'YYYY-MM-DD') AS work_date,
            s.note, s.is_location_missing, s.state, s.decided_by, s.decided_at,
            s.decision_reason, s.created_at, s.decided_visit_id,
            v.finding AS decided_finding
     FROM repair_submissions s
     LEFT JOIN site_inspections v ON v.id = s.decided_visit_id
     WHERE s.issue_id = :issue_id
       AND (:assignment_id IS NULL OR s.assignment_id = :assignment_id)
     ORDER BY s.id`,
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
      decidedBy: row.DECIDED_BY,
      decidedAt: row.DECIDED_AT,
      decisionReason: row.DECISION_REASON,
      decidedVisitId: row.DECIDED_VISIT_ID,
      decidedFinding: row.DECIDED_FINDING,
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

// A repair submission counts as the update of its day. Nothing with a doubtful
// time counts, until a person has cleared the flag.
export async function hasEvidenceOn(
  connection: Connection,
  assignmentId: number,
  day: Day,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT u.id FROM progress_updates u
     WHERE u.assignment_id = :assignment_id
       AND u.work_date = TO_DATE(:day, 'YYYY-MM-DD')
       AND NOT EXISTS (SELECT 1 FROM issue_flags f
                       WHERE f.progress_update_id = u.id
                         AND f.flag_type = 'TIME_MISMATCH'
                         AND f.cleared_at IS NULL)
     UNION ALL
     SELECT s.id FROM repair_submissions s
     WHERE s.assignment_id = :assignment_id
       AND s.work_date = TO_DATE(:day, 'YYYY-MM-DD')
       AND NOT EXISTS (SELECT 1 FROM issue_flags f
                       WHERE f.submission_id = s.id AND f.inspection_id IS NULL
                         AND f.flag_type = 'TIME_MISMATCH'
                         AND f.cleared_at IS NULL)`,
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

export interface SubmissionToDecide {
  id: number;
  issueId: number;
  assignmentId: number;
  state: SubmissionState;
  // When the server received the photos.
  sentAt: Date;
  // When the last one was taken, corrected by the clock of the phone.
  takenAt: Date | null;
}

export async function findSubmission(
  connection: Connection,
  id: number,
): Promise<SubmissionToDecide | undefined> {
  const [submission] = await findSubmissions(connection, "s.id = :id", { id });
  return submission;
}

export async function findLastSubmission(
  connection: Connection,
  issueId: number,
): Promise<SubmissionToDecide | undefined> {
  const submissions = await findSubmissions(
    connection,
    "s.issue_id = :issue_id",
    { issue_id: issueId },
  );
  return submissions.at(-1);
}

export function findWaitingSubmissions(
  connection: Connection,
): Promise<SubmissionToDecide[]> {
  return findSubmissions(connection, "s.state = 'SUBMITTED'", {});
}

async function findSubmissions(
  connection: Connection,
  condition: string,
  binds: Record<string, number>,
): Promise<SubmissionToDecide[]> {
  const rows = await queryOn<{
    ID: number;
    ISSUE_ID: number;
    ASSIGNMENT_ID: number;
    STATE: SubmissionState;
    SENT_AT: Date;
    TAKEN_AT: Date | null;
  }>(
    connection,
    `SELECT s.id, s.issue_id, s.assignment_id, s.state,
            (SELECT MIN(p.received_at) FROM issue_photos p
             WHERE p.submission_id = s.id) AS sent_at,
            (SELECT MAX(p.captured_at
                        + (p.received_at - NVL(p.device_time, p.received_at)))
             FROM issue_photos p WHERE p.submission_id = s.id) AS taken_at
     FROM repair_submissions s WHERE ${condition} ORDER BY s.id`,
    binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    assignmentId: row.ASSIGNMENT_ID,
    state: row.STATE,
    sentAt: row.SENT_AT,
    takenAt: row.TAKEN_AT,
  }));
}

export async function decideSubmission(
  connection: Connection,
  id: number,
  decision: {
    state: "APPROVED" | "REJECTED";
    visitId: number;
    adminId: number;
    reason?: string;
  },
): Promise<void> {
  await connection.execute(
    `UPDATE repair_submissions
     SET state = :state, decided_by = :admin_id, decision_reason = :reason,
         decided_visit_id = :visit_id,
         decided_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    {
      id,
      state: decision.state,
      admin_id: decision.adminId,
      reason: decision.reason ?? null,
      visit_id: decision.visitId,
    },
  );
}

export interface ApprovedRepair {
  submissionId: number;
  repairRound: number;
  approvedAt: Date;
}

// The latest repair that was approved after an Officer found it repaired.
export async function findApprovedRepair(
  connection: Connection,
  issueId: number,
): Promise<ApprovedRepair | null> {
  return (await findApprovedRepairs(connection, issueId)).at(-1) ?? null;
}

export async function findApprovedRepairOf(
  connection: Connection,
  issueId: number,
  repairRound: number,
): Promise<ApprovedRepair | undefined> {
  return (await findApprovedRepairs(connection, issueId)).find(
    (repair) => repair.repairRound === repairRound,
  );
}

async function findApprovedRepairs(
  connection: Connection,
  issueId: number,
): Promise<ApprovedRepair[]> {
  const rows = await queryOn<{
    ID: number;
    REPAIR_ROUND: number;
    DECIDED_AT: Date;
  }>(
    connection,
    `SELECT s.id, s.repair_round, s.decided_at FROM repair_submissions s
     JOIN site_inspections v ON v.id = s.decided_visit_id
     WHERE s.issue_id = :issue_id AND s.state = 'APPROVED'
       AND v.finding = 'REPAIRED'
     ORDER BY s.id`,
    { issue_id: issueId },
  );
  return rows.map((row) => ({
    submissionId: row.ID,
    repairRound: row.REPAIR_ROUND,
    approvedAt: row.DECIDED_AT,
  }));
}

// The approved repairs of all issues in the box, also of issues that were
// reopened later.
export async function findApprovedRepairsIn(
  connection: Connection,
  box: Box,
): Promise<ApprovedRepairNear[]> {
  const rows = await queryOn<{
    ISSUE_ID: number;
    LATITUDE: number;
    LONGITUDE: number;
    DECIDED_AT: Date;
    COMPANY_NAME: string;
    IS_RESOLVED: number;
  }>(
    connection,
    `SELECT s.issue_id, i.latitude, i.longitude, s.decided_at, c.company_name,
            CASE WHEN i.status = 'RESOLVED' AND i.closure_type IS NULL
              THEN 1 ELSE 0 END AS is_resolved
     FROM repair_submissions s
     JOIN issues i ON i.id = s.issue_id
     JOIN assignments a ON a.id = s.assignment_id
     JOIN contractors c ON c.id = a.contractor_id
     WHERE s.state = 'APPROVED'
       AND i.latitude BETWEEN :min_latitude AND :max_latitude
       AND i.longitude BETWEEN :min_longitude AND :max_longitude`,
    {
      min_latitude: box.minLatitude,
      max_latitude: box.maxLatitude,
      min_longitude: box.minLongitude,
      max_longitude: box.maxLongitude,
    },
  );
  return rows.map((row) => ({
    issueId: row.ISSUE_ID,
    latitude: row.LATITUDE,
    longitude: row.LONGITUDE,
    approvedAt: row.DECIDED_AT,
    contractor: row.COMPANY_NAME,
    isResolved: row.IS_RESOLVED === 1,
  }));
}
