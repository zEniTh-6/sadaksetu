import oracledb, { type Connection } from "oracledb";
import { query } from "./pool";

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
  | "ISSUE_RESOLVED";

export interface Notification {
  id: number;
  issueId: number | null;
  eventType: NotificationEvent;
  message: string | null;
  createdAt: Date;
}

export async function insertNotification(
  connection: Connection,
  notification: {
    userId: number;
    issueId: number;
    eventType: NotificationEvent;
    message?: string;
  },
): Promise<void> {
  await connection.execute(
    `INSERT INTO notifications (user_id, issue_id, event_type, message, created_at)
     VALUES (:user_id, :issue_id, :event_type, :message,
             SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      user_id: notification.userId,
      issue_id: notification.issueId,
      event_type: notification.eventType,
      message: { val: notification.message ?? null, type: oracledb.STRING },
    },
  );
}

export async function findNotifications(
  userId: number,
  offset: number,
  limit: number,
): Promise<Notification[]> {
  const rows = await query<{
    ID: number;
    ISSUE_ID: number | null;
    EVENT_TYPE: NotificationEvent;
    MESSAGE: string | null;
    CREATED_AT: Date;
  }>(
    `SELECT id, issue_id, event_type, message, created_at FROM notifications
     WHERE user_id = :user_id
     ORDER BY created_at DESC, id DESC
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { user_id: userId, first: offset, page_size: limit },
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    eventType: row.EVENT_TYPE,
    message: row.MESSAGE,
    createdAt: row.CREATED_AT,
  }));
}

export async function countNotifications(userId: number): Promise<number> {
  const [row] = await query<{ TOTAL: number }>(
    "SELECT COUNT(*) AS total FROM notifications WHERE user_id = :user_id",
    { user_id: userId },
  );
  return row.TOTAL;
}
