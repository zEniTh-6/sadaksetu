import oracledb, { type BindParameter, type Connection } from "oracledb";
import type {
  DeadlineEvent,
  DeadlineEventType,
  PauseCause,
} from "../domain/deadlineClock";
import type { Day } from "../domain/workingDays";
import { idList, queryOn, timeBind } from "./pool";

export interface Assignment {
  id: number;
  issueId: number;
  contractor: {
    id: number;
    companyName: string;
    contactPhone: string | null;
    userId: number;
  };
  // Who gave the job to the contractor. This never changes.
  assignedBy: number;
  // The Officer who is responsible now.
  officerId: number;
  repairRound: number;
  instructions: string | null;
  defaultDeadline: Day;
  assignedAt: Date;
  startedAt: Date | null;
  // When the contractor pressed the button, by the phone's clock, and what that
  // clock said when it was sent.
  phoneStartedAt: Date | null;
  phoneClockAt: Date | null;
  endedAt: Date | null;
  endReason: string | null;
  // Set when the repair is approved: when it was submitted, and if in time.
  completedAt: Date | null;
  isOnTime: boolean | null;
  events: DeadlineEvent[];
}

interface AssignmentRow {
  ID: number;
  ISSUE_ID: number;
  CONTRACTOR_ID: number;
  COMPANY_NAME: string;
  CONTACT_PHONE: string | null;
  USER_ID: number;
  ASSIGNED_BY: number;
  OFFICER_ID: number;
  REPAIR_ROUND: number;
  INSTRUCTIONS: string | null;
  DEFAULT_DEADLINE: Day;
  CREATED_AT: Date;
  STARTED_AT: Date | null;
  PHONE_STARTED_AT: Date | null;
  PHONE_CLOCK_AT: Date | null;
  ENDED_AT: Date | null;
  END_REASON: string | null;
  COMPLETED_AT: Date | null;
  IS_ON_TIME: number | null;
}

interface EventRow {
  ASSIGNMENT_ID: number;
  EVENT_TYPE: DeadlineEventType;
  DEADLINE: Day;
  REASON: string | null;
  PAUSE_CAUSE: PauseCause | null;
  CREATED_AT: Date;
}

const SELECT_ASSIGNMENT = `
  SELECT a.id, a.issue_id, a.contractor_id, c.company_name, c.contact_phone,
         u.id AS user_id, a.assigned_by, a.officer_id, a.repair_round,
         a.instructions,
         TO_CHAR(a.default_deadline_on, 'YYYY-MM-DD') AS default_deadline,
         a.created_at, a.started_at, a.phone_started_at, a.phone_clock_at,
         a.ended_at, a.end_reason,
         a.completed_at, a.is_on_time
  FROM assignments a
  JOIN contractors c ON c.id = a.contractor_id
  JOIN users u ON u.contractor_id = c.id`;

async function findAssignments(
  connection: Connection,
  condition: string,
  binds: Record<string, BindParameter | number>,
): Promise<Assignment[]> {
  const rows = await queryOn<AssignmentRow>(
    connection,
    `${SELECT_ASSIGNMENT} WHERE ${condition} ORDER BY a.created_at, a.id`,
    binds,
  );
  const events = await findDeadlineEvents(
    connection,
    rows.map((row) => row.ID),
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    contractor: {
      id: row.CONTRACTOR_ID,
      companyName: row.COMPANY_NAME,
      contactPhone: row.CONTACT_PHONE,
      userId: row.USER_ID,
    },
    assignedBy: row.ASSIGNED_BY,
    officerId: row.OFFICER_ID,
    repairRound: row.REPAIR_ROUND,
    instructions: row.INSTRUCTIONS,
    defaultDeadline: row.DEFAULT_DEADLINE,
    assignedAt: row.CREATED_AT,
    startedAt: row.STARTED_AT,
    phoneStartedAt: row.PHONE_STARTED_AT,
    phoneClockAt: row.PHONE_CLOCK_AT,
    endedAt: row.ENDED_AT,
    endReason: row.END_REASON,
    completedAt: row.COMPLETED_AT,
    isOnTime: row.IS_ON_TIME === null ? null : row.IS_ON_TIME === 1,
    events: events.get(row.ID) ?? [],
  }));
}

async function findDeadlineEvents(
  connection: Connection,
  assignmentIds: number[],
): Promise<Map<number, DeadlineEvent[]>> {
  const events = new Map<number, DeadlineEvent[]>();
  // Oracle allows 1000 values in one IN list.
  for (let start = 0; start < assignmentIds.length; start += 1000) {
    const ids = idList(assignmentIds.slice(start, start + 1000));
    const rows = await queryOn<EventRow>(
      connection,
      `SELECT assignment_id, event_type,
              TO_CHAR(deadline_on, 'YYYY-MM-DD') AS deadline, reason,
              pause_cause, created_at
       FROM deadline_events WHERE assignment_id IN (${ids.sql})
       ORDER BY created_at, id`,
      ids.binds,
    );
    for (const row of rows) {
      const event = {
        type: row.EVENT_TYPE,
        at: row.CREATED_AT,
        deadline: row.DEADLINE,
        reason: row.REASON,
        pauseCause: row.PAUSE_CAUSE,
      };
      const known = events.get(row.ASSIGNMENT_ID);
      if (known) {
        known.push(event);
      } else {
        events.set(row.ASSIGNMENT_ID, [event]);
      }
    }
  }
  return events;
}

export function findIssueAssignments(
  connection: Connection,
  issueId: number,
): Promise<Assignment[]> {
  return findAssignments(connection, "a.issue_id = :issue_id", {
    issue_id: issueId,
  });
}

export async function findOpenAssignments(
  connection: Connection,
  issueIds: number[],
): Promise<Map<number, Assignment>> {
  if (issueIds.length === 0) {
    return new Map();
  }
  const ids = idList(issueIds);
  const open = await findAssignments(
    connection,
    `a.issue_id IN (${ids.sql}) AND a.ended_at IS NULL`,
    ids.binds,
  );
  return new Map(open.map((assignment) => [assignment.issueId, assignment]));
}

export async function findOpenAssignment(
  connection: Connection,
  issueId: number,
): Promise<Assignment | undefined> {
  return (await findOpenAssignments(connection, [issueId])).get(issueId);
}

export function findContractorJobs(
  connection: Connection,
  contractorId: number,
): Promise<Assignment[]> {
  return findAssignments(
    connection,
    "a.contractor_id = :contractor_id AND a.ended_at IS NULL",
    { contractor_id: contractorId },
  );
}

export function findOfficerJobs(
  connection: Connection,
  officerId: number,
): Promise<Assignment[]> {
  return findAssignments(
    connection,
    "a.officer_id = :officer_id AND a.ended_at IS NULL",
    { officer_id: officerId },
  );
}

export async function setJobOfficer(
  connection: Connection,
  id: number,
  officerId: number,
): Promise<void> {
  await connection.execute(
    "UPDATE assignments SET officer_id = :officer_id WHERE id = :id",
    { id, officer_id: officerId },
  );
}

export function findAllOpenAssignments(
  connection: Connection,
): Promise<Assignment[]> {
  return findAssignments(connection, "a.ended_at IS NULL", {});
}

// Jobs that went to someone else since then. A job that ended because the report
// was closed has an entry of its own in the audit log.
export function findReassignedJobs(
  connection: Connection,
  since: Date,
): Promise<Assignment[]> {
  return findAssignments(
    connection,
    `a.ended_at >= :since AND a.completed_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM audit_log l
                       WHERE l.issue_id = a.issue_id
                         AND l.action = 'JOB_CANCELLED'
                         AND l.entity_id = a.id)`,
    { since: timeBind(since) },
  );
}

// Jobs that a contractor had started and still had at this time.
export function findStartedJobsAt(
  connection: Connection,
  time: Date,
): Promise<Assignment[]> {
  return findAssignments(
    connection,
    "a.started_at < :time AND (a.ended_at IS NULL OR a.ended_at > :time)",
    { time: timeBind(time) },
  );
}

export async function insertAssignment(
  connection: Connection,
  assignment: {
    issueId: number;
    contractorId: number;
    assignedBy: number;
    officerId: number;
    repairRound: number;
    instructions?: string;
    defaultDeadline: Day;
  },
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO assignments (issue_id, contractor_id, assigned_by, officer_id,
                              repair_round, instructions, default_deadline_on, created_at)
     VALUES (:issue_id, :contractor_id, :assigned_by, :officer_id, :repair_round,
             :instructions, TO_DATE(:default_deadline, 'YYYY-MM-DD'),
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: assignment.issueId,
      contractor_id: assignment.contractorId,
      assigned_by: assignment.assignedBy,
      officer_id: assignment.officerId,
      repair_round: assignment.repairRound,
      instructions: assignment.instructions ?? null,
      default_deadline: assignment.defaultDeadline,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function startAssignment(
  connection: Connection,
  id: number,
): Promise<void> {
  await connection.execute(
    `UPDATE assignments SET started_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id },
  );
}

export async function setPhoneStart(
  connection: Connection,
  id: number,
  startedAt: Date,
  clockAt: Date | undefined,
): Promise<void> {
  await connection.execute(
    `UPDATE assignments
     SET phone_started_at = :started_at, phone_clock_at = :clock_at
     WHERE id = :id`,
    { id, started_at: timeBind(startedAt), clock_at: timeBind(clockAt) },
  );
}

export async function endAssignment(
  connection: Connection,
  id: number,
  reason: string,
): Promise<void> {
  await connection.execute(
    `UPDATE assignments
     SET ended_at = SYSTIMESTAMP AT TIME ZONE 'UTC', end_reason = :reason
     WHERE id = :id`,
    { id, reason },
  );
}

export async function completeAssignment(
  connection: Connection,
  id: number,
  completedAt: Date,
  isOnTime: boolean,
): Promise<void> {
  await connection.execute(
    `UPDATE assignments
     SET ended_at = SYSTIMESTAMP AT TIME ZONE 'UTC',
         end_reason = 'The repair was approved',
         completed_at = :completed_at, is_on_time = :is_on_time
     WHERE id = :id`,
    {
      id,
      completed_at: timeBind(completedAt),
      is_on_time: isOnTime ? 1 : 0,
    },
  );
}

export async function insertDeadlineEvent(
  connection: Connection,
  event: {
    assignmentId: number;
    type: DeadlineEventType;
    deadline: Day;
    reason?: string;
    pauseCause?: PauseCause;
    createdBy: number;
  },
): Promise<void> {
  await connection.execute(
    `INSERT INTO deadline_events (assignment_id, event_type, deadline_on, reason,
                                  pause_cause, created_by, created_at)
     VALUES (:assignment_id, :event_type, TO_DATE(:deadline, 'YYYY-MM-DD'),
             :reason, :pause_cause, :created_by, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      assignment_id: event.assignmentId,
      event_type: event.type,
      deadline: event.deadline,
      reason: event.reason ?? null,
      pause_cause: event.pauseCause ?? null,
      created_by: event.createdBy,
    },
  );
}
