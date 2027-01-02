import oracledb, { type Connection } from "oracledb";
import type { Finding } from "../domain/repairDecision";
import type { ApprovedJob, Cause, Return } from "../domain/trackRecord";
import { queryOn, timeBind } from "./pool";

interface Scope {
  // All contractors, if it is left out.
  contractorId?: number;
  since: Date;
}

// The approved repairs s of jobs a that count.
const COUNTED = `s.state = 'APPROVED' AND s.decided_at >= :since
  AND (:contractor_id IS NULL OR a.contractor_id = :contractor_id)`;

const COUNTED_JOBS = `SELECT a.id FROM assignments a
  JOIN repair_submissions s ON s.assignment_id = a.id WHERE ${COUNTED}`;

const bindsOf = ({ contractorId, since }: Scope) => ({
  since: timeBind(since),
  contractor_id: { val: contractorId ?? null, type: oracledb.NUMBER },
});

// The approved jobs of each contractor, the latest approval first.
export async function findApprovedJobs(
  connection: Connection,
  scope: Scope,
): Promise<Map<number, ApprovedJob[]>> {
  const rows = await queryOn<{
    ID: number;
    CONTRACTOR_ID: number;
    ISSUE_ID: number;
    SUBMISSION_ID: number;
    DECIDED_AT: Date;
    COMPLETED_AT: Date;
    IS_ON_TIME: number;
    IS_EXTENDED: number;
    DEADLINE: string;
  }>(
    connection,
    `SELECT a.id, a.contractor_id, a.issue_id, s.id AS submission_id,
            s.decided_at, a.completed_at, a.is_on_time,
            CASE WHEN EXISTS (SELECT 1 FROM deadline_events e
                              WHERE e.assignment_id = a.id
                                AND e.event_type = 'EXTENDED')
              THEN 1 ELSE 0 END AS is_extended,
            (SELECT TO_CHAR(MAX(e.deadline_on) KEEP (
                      DENSE_RANK LAST ORDER BY e.created_at, e.id), 'YYYY-MM-DD')
             FROM deadline_events e WHERE e.assignment_id = a.id) AS deadline
     FROM assignments a JOIN repair_submissions s ON s.assignment_id = a.id
     WHERE ${COUNTED} ORDER BY s.decided_at DESC, s.id DESC`,
    bindsOf(scope),
  );
  const rejections = await findRejections(connection, scope);
  const returns = await findReturns(connection, scope);
  const jobs = new Map<number, ApprovedJob[]>();
  for (const row of rows) {
    const job = {
      assignmentId: row.ID,
      issueId: row.ISSUE_ID,
      approvedAt: row.DECIDED_AT,
      completedAt: row.COMPLETED_AT,
      isOnTime: row.IS_ON_TIME === 1,
      isExtended: row.IS_EXTENDED === 1,
      deadline: row.DEADLINE,
      rejections: rejections.get(row.ID) ?? [],
      returns: returns.get(row.SUBMISSION_ID) ?? [],
    };
    addTo(jobs, row.CONTRACTOR_ID, job);
  }
  return jobs;
}

function addTo<Item>(map: Map<number, Item[]>, key: number, item: Item): void {
  const known = map.get(key);
  if (known) {
    known.push(item);
  } else {
    map.set(key, [item]);
  }
}

async function findRejections(connection: Connection, scope: Scope) {
  const rows = await queryOn<{
    ASSIGNMENT_ID: number;
    FINDING: Finding | null;
    DECISION_REASON: string;
    DECIDED_AT: Date;
  }>(
    connection,
    `SELECT r.assignment_id, v.finding, r.decision_reason, r.decided_at
     FROM repair_submissions r
     LEFT JOIN site_inspections v ON v.id = r.decided_visit_id
     WHERE r.state = 'REJECTED' AND r.assignment_id IN (${COUNTED_JOBS})
     ORDER BY r.id`,
    bindsOf(scope),
  );
  const rejections = new Map<number, ApprovedJob["rejections"]>();
  for (const row of rows) {
    addTo(rejections, row.ASSIGNMENT_ID, {
      finding: row.FINDING,
      reason: row.DECISION_REASON,
      at: row.DECIDED_AT,
    });
  }
  return rejections;
}

// By the approved repair that came back. A new report counts while it is
// accepted, for the last repair before it. Clearing its flag without a cause
// says that it was no recurrence. A recorded cause stays.
async function findReturns(connection: Connection, scope: Scope) {
  const recurrences = await queryOn<{
    SUBMISSION_ID: number;
    ISSUE_ID: number;
    CREATED_AT: Date;
    CAUSE: Cause | null;
    REASON: string | null;
  }>(
    connection,
    `SELECT x.submission_id, x.issue_id, x.created_at, c.cause, c.reason
     FROM (SELECT n.id AS issue_id, n.created_at,
                  (SELECT MAX(p.id) KEEP (DENSE_RANK LAST ORDER BY p.decided_at)
                   FROM repair_submissions p
                   WHERE p.issue_id = f.related_issue_id
                     AND p.state = 'APPROVED'
                     AND p.decided_at <= n.created_at) AS submission_id
           FROM issue_flags f JOIN issues n ON n.id = f.issue_id
           WHERE f.flag_type = 'RECURRING'
             AND (f.cleared_at IS NULL OR EXISTS (
                   SELECT 1 FROM repair_causes r WHERE r.issue_id = n.id))
             AND f.related_issue_id IS NOT NULL
             AND n.status <> 'REPORTED' AND n.closure_type IS NULL) x
     JOIN repair_submissions s ON s.id = x.submission_id
     JOIN assignments a ON a.id = s.assignment_id
     LEFT JOIN repair_causes c ON c.issue_id = x.issue_id
     WHERE ${COUNTED} ORDER BY x.created_at, x.issue_id`,
    bindsOf(scope),
  );
  const disputes = await queryOn<{
    SUBMISSION_ID: number;
    ID: number;
    DECIDED_AT: Date;
    CAUSE: Cause | null;
    REASON: string | null;
  }>(
    connection,
    `SELECT d.submission_id, d.id, d.decided_at, c.cause, c.reason
     FROM disputes d
     JOIN repair_submissions s ON s.id = d.submission_id
     JOIN assignments a ON a.id = s.assignment_id
     LEFT JOIN repair_causes c ON c.dispute_id = d.id
     WHERE d.decision IN ('SAME_CONTRACTOR', 'NEW_ASSIGNMENT') AND ${COUNTED}
     ORDER BY d.id`,
    bindsOf(scope),
  );
  const returns = new Map<number, Return[]>();
  for (const row of recurrences) {
    addTo<Return>(returns, row.SUBMISSION_ID, {
      about: { type: "RECURRENCE", issueId: row.ISSUE_ID },
      at: row.CREATED_AT,
      cause: row.CAUSE,
      reason: row.REASON,
    });
  }
  for (const row of disputes) {
    addTo<Return>(returns, row.SUBMISSION_ID, {
      about: { type: "DISPUTE", id: row.ID },
      at: row.DECIDED_AT,
      cause: row.CAUSE,
      reason: row.REASON,
    });
  }
  return returns;
}
