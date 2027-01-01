import oracledb, { type Connection } from "oracledb";
import { queryOn } from "./pool";
import type { User } from "./users";

export type AuditAction =
  | "LOGIN"
  | "FAILED_LOGIN_BURST"
  | "ACCOUNT_CREATED"
  | "ROLE_CHANGED"
  | "ACCOUNT_DISABLED"
  | "ACCOUNT_ENABLED"
  | "ISSUE_REPORTED"
  | "ISSUE_SUPPORTED"
  | "STATUS_CHANGED"
  | "ISSUE_CLOSED"
  | "INFO_REQUESTED"
  | "FLAG_RAISED"
  | "FLAG_CLEARED"
  | "FLAG_CONFIRMED"
  | "PRIORITY_SET"
  | "PRIORITY_CHANGED"
  | "CONTRACTOR_RENAMED"
  | "CONTRACTOR_PHONE_CHANGED"
  | "CONTRACTOR_DISABLED"
  | "CONTRACTOR_ENABLED"
  | "CALENDAR_ADDED"
  | "CALENDAR_CHANGED"
  | "CALENDAR_DELETED"
  | "JOB_ASSIGNED"
  | "JOB_REASSIGNED"
  | "JOB_CANCELLED"
  | "DEADLINE_PAUSED"
  | "DEADLINE_RESUMED"
  | "DEADLINE_EXTENDED"
  | "DEADLINE_SHORTENED"
  | "WORK_STARTED"
  | "PROGRESS_ADDED"
  | "REPAIR_SUBMITTED"
  | "SITE_PHOTO_ADDED"
  | "FINDING_SAVED"
  | "REPAIR_APPROVED"
  | "REPAIR_REJECTED"
  | "REPAIR_SENT_BACK"
  | "VISIT_ASKED"
  | "FEEDBACK_SENT"
  | "OWN_APPROVAL_DISPUTED"
  | "DISPUTE_DECIDED"
  | "REINSPECTION_ASKED"
  | "REINSPECTION_CANCELLED";

export interface AuditEntry {
  // Left out when the system acts, or when nobody is logged in.
  actor?: User;
  action: AuditAction;
  entityType:
    | "USER"
    | "ISSUE"
    | "ISSUE_SUPPORT"
    | "ISSUE_FLAG"
    | "INFO_REQUEST"
    | "PRIORITY_DECISION"
    | "CONTRACTOR"
    | "CALENDAR_PERIOD"
    | "ASSIGNMENT"
    | "PROGRESS_UPDATE"
    | "REPAIR_SUBMISSION"
    | "SITE_INSPECTION"
    | "FEEDBACK_ANSWER"
    | "DISPUTE"
    | "REINSPECTION";
  entityId?: number;
  issueId?: number;
  oldValue?: string;
  newValue?: string;
  reason?: string;
  evidenceRefs?: string;
}

// So that opening the same page again does not fill the log.
export async function isAudited(
  connection: Connection,
  actorId: number,
  action: AuditAction,
  entityId: number,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM audit_log
     WHERE actor_id = :actor_id AND action = :action AND entity_id = :entity_id
     FETCH FIRST 1 ROWS ONLY`,
    { actor_id: actorId, action, entity_id: entityId },
  );
  return rows.length > 0;
}

// The log is append-only: this module must never get an update or a delete.
export async function insertAuditEntry(
  connection: Connection,
  entry: AuditEntry,
): Promise<void> {
  await connection.execute(
    `INSERT INTO audit_log (actor_id, actor_role, action, entity_type, entity_id,
                            issue_id, old_value, new_value, reason,
                            evidence_refs, created_at)
     VALUES (:actor_id, :actor_role, :action, :entity_type, :entity_id,
             :issue_id, :old_value, :new_value, :reason,
             :evidence_refs, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      actor_id: { val: entry.actor?.id ?? null, type: oracledb.NUMBER },
      actor_role: entry.actor?.role ?? "SYSTEM",
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: { val: entry.entityId ?? null, type: oracledb.NUMBER },
      issue_id: { val: entry.issueId ?? null, type: oracledb.NUMBER },
      old_value: entry.oldValue ?? null,
      new_value: entry.newValue ?? null,
      reason: entry.reason ?? null,
      evidence_refs: entry.evidenceRefs ?? null,
    },
  );
}
