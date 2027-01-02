import type { Closure } from "./issues";
import type { IssueStatus } from "../domain/issueStatus";
import oracledb, { type Connection } from "oracledb";
import { query, queryOn } from "./pool";

export type NotificationEvent =
  | "ISSUE_ACCEPTED"
  | "ISSUE_REJECTED"
  | "ISSUE_DUPLICATE"
  | "INFO_REQUESTED"
  | "JOB_ASSIGNED"
  | "JOB_TAKEN_AWAY"
  | "JOB_CANCELLED"
  | "JOB_PRIORITY_CHANGED"
  | "DEADLINE_PAUSED"
  | "DEADLINE_RESUMED"
  | "DEADLINE_CHANGED"
  | "WORK_STARTED"
  | "REPAIR_SUBMITTED"
  | "MISSED_PROGRESS"
  | "REPAIR_APPROVED"
  | "REPAIR_REJECTED"
  | "REPAIR_UNFINISHED"
  | "REPAIR_CHECKED"
  | "VISIT_ASKED"
  | "ISSUE_RESOLVED"
  | "DEADLINE_MISSED"
  | "VISIT_LATE"
  | "DECISION_LATE"
  | "ISSUE_REOPENED"
  | "JOB_REOPENED"
  | "OFFICER_NEEDED"
  | "DISPUTE_OPENED"
  | "DISPUTE_DISMISSED"
  | "REINSPECTION_PLANNED"
  | "REINSPECTION_ASKED"
  | "REINSPECTION_CANCELLED"
  | "REINSPECTION_DONE"
  | "ACTION_REQUESTED"
  | "ADMIN_MOVED_DEADLINE"
  | "ADMIN_REASSIGNED"
  | "JOBS_HANDED_OVER"
  | "ADMIN_PASSWORD_RESET"
  | "PHOTO_DOUBTED"
  | "AI_UNAVAILABLE"
  | "SITE_CHECK_DONE"
  | "SITE_CHECK_CANCELLED"
  | "DETAIL_ADDED"
  | "REJECTION_UNDONE"
  | "REJECTION_KEPT"
  | "REMINDER";

// How much is late for one person, only for a REMINDER.
export interface LateCounts {
  overdue: number;
  visits: number;
  decisions: number;
  disputes: number;
  reinspections: number;
  siteChecks: number;
}

export interface Notification {
  id: number;
  issueId: number | null;
  issue: {
    status: IssueStatus;
    closureType: Closure["type"] | null;
    isOwnReport: boolean;
    // Contractors can open only the jobs they have now.
    isOwnOpenJob: boolean;
  } | null;
  eventType: NotificationEvent;
  message: string | null;
  isRead: boolean;
  lateCounts: LateCounts | null;
  // Only for JOBS_HANDED_OVER.
  jobCount: number | null;
  createdAt: Date;
}

export async function insertNotification(
  connection: Connection,
  notification: {
    userId: number;
    issueId?: number;
    eventType: NotificationEvent;
    message?: string;
    jobCount?: number;
  },
): Promise<void> {
  await connection.execute(
    `INSERT INTO notifications (user_id, issue_id, event_type, message,
                                job_count, created_at)
     VALUES (:user_id, :issue_id, :event_type, :message, :job_count,
             SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      user_id: notification.userId,
      issue_id: { val: notification.issueId ?? null, type: oracledb.NUMBER },
      event_type: notification.eventType,
      job_count: { val: notification.jobCount ?? null, type: oracledb.NUMBER },
      message: { val: notification.message ?? null, type: oracledb.STRING },
    },
  );
}

export async function insertReminder(
  connection: Connection,
  userId: number,
  {
    overdue,
    visits,
    decisions,
    disputes,
    reinspections,
    siteChecks,
  }: LateCounts,
): Promise<void> {
  await connection.execute(
    `INSERT INTO notifications (user_id, event_type, overdue_count, visit_count,
                                decision_count, dispute_count, recheck_count,
                                site_check_count, created_at)
     VALUES (:user_id, 'REMINDER', :overdue, :visits, :decisions, :disputes,
             :reinspections, :site_checks,
             SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      user_id: userId,
      overdue,
      visits,
      decisions,
      disputes,
      reinspections,
      site_checks: siteChecks,
    },
  );
}

export async function findLastNotificationOf(
  connection: Connection,
  userId: number,
  eventType: NotificationEvent,
): Promise<Date | null> {
  const [row] = await queryOn<{ LAST_AT: Date | null }>(
    connection,
    `SELECT MAX(created_at) AS last_at FROM notifications
     WHERE user_id = :user_id AND event_type = :event_type`,
    { user_id: userId, event_type: eventType },
  );
  return row.LAST_AT;
}

export async function findLastNotification(
  connection: Connection,
  issueId: number,
  eventType: NotificationEvent,
): Promise<Date | null> {
  const [row] = await queryOn<{ LAST_AT: Date | null }>(
    connection,
    `SELECT MAX(created_at) AS last_at FROM notifications
     WHERE issue_id = :issue_id AND event_type = :event_type`,
    { issue_id: issueId, event_type: eventType },
  );
  return row.LAST_AT;
}

const WHOSE = {
  all: "user_id = :user_id",
  unread: "user_id = :user_id AND read_at IS NULL",
};

export async function findNotifications(
  userId: number,
  which: keyof typeof WHOSE,
  offset: number,
  limit: number,
): Promise<Notification[]> {
  const rows = await query<{
    ID: number;
    ISSUE_ID: number | null;
    STATUS: IssueStatus;
    CLOSURE_TYPE: Closure["type"] | null;
    REPORTER_ID: number;
    HAS_OPEN_JOB: number;
    EVENT_TYPE: NotificationEvent;
    MESSAGE: string | null;
    READ_AT: Date | null;
    OVERDUE_COUNT: number | null;
    VISIT_COUNT: number | null;
    DECISION_COUNT: number | null;
    DISPUTE_COUNT: number | null;
    RECHECK_COUNT: number | null;
    SITE_CHECK_COUNT: number | null;
    JOB_COUNT: number | null;
    CREATED_AT: Date;
  }>(
    `SELECT n.id, n.issue_id, n.event_type, n.message, n.read_at,
            n.overdue_count, n.visit_count, n.decision_count, n.dispute_count,
            n.recheck_count, n.site_check_count, n.job_count, n.created_at,
            i.status, i.closure_type, i.reporter_id,
            CASE WHEN EXISTS (
              SELECT 1 FROM assignments a
              JOIN users u ON u.contractor_id = a.contractor_id
              WHERE u.id = n.user_id AND a.issue_id = n.issue_id
                AND a.ended_at IS NULL
            ) THEN 1 ELSE 0 END AS has_open_job
     FROM notifications n LEFT JOIN issues i ON i.id = n.issue_id
     WHERE ${WHOSE[which]}
     ORDER BY n.created_at DESC, n.id DESC
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { user_id: userId, first: offset, page_size: limit },
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    issue:
      row.ISSUE_ID === null
        ? null
        : {
            status: row.STATUS,
            closureType: row.CLOSURE_TYPE,
            isOwnReport: row.REPORTER_ID === userId,
            isOwnOpenJob: row.HAS_OPEN_JOB === 1,
          },
    eventType: row.EVENT_TYPE,
    message: row.MESSAGE,
    isRead: row.READ_AT !== null,
    lateCounts:
      row.EVENT_TYPE === "REMINDER"
        ? {
            overdue: row.OVERDUE_COUNT!,
            visits: row.VISIT_COUNT!,
            decisions: row.DECISION_COUNT!,
            // Reminders from before these existed.
            disputes: row.DISPUTE_COUNT ?? 0,
            reinspections: row.RECHECK_COUNT ?? 0,
            siteChecks: row.SITE_CHECK_COUNT ?? 0,
          }
        : null,
    jobCount: row.JOB_COUNT,
    createdAt: row.CREATED_AT,
  }));
}

export async function countNotifications(
  userId: number,
  which: keyof typeof WHOSE,
): Promise<number> {
  const [row] = await query<{ TOTAL: number }>(
    `SELECT COUNT(*) AS total FROM notifications WHERE ${WHOSE[which]}`,
    { user_id: userId },
  );
  return row.TOTAL;
}

// Returns false if the person has no such notification.
export async function markRead(
  connection: Connection,
  userId: number,
  id: number,
): Promise<boolean> {
  const result = await connection.execute(
    `UPDATE notifications
     SET read_at = NVL(read_at, SYSTIMESTAMP AT TIME ZONE 'UTC')
     WHERE id = :id AND user_id = :user_id`,
    { id, user_id: userId },
  );
  return result.rowsAffected === 1;
}

export async function markReadUpTo(
  connection: Connection,
  userId: number,
  lastId: number,
): Promise<void> {
  await connection.execute(
    `UPDATE notifications SET read_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE user_id = :user_id AND id <= :last_id AND read_at IS NULL`,
    { user_id: userId, last_id: lastId },
  );
}
