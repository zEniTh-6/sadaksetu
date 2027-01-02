import oracledb, { type BindParameter, type Connection } from "oracledb";
import { queryOn, timeBind } from "./pool";
import type { Role, User } from "./users";

export const AUDIT_ACTIONS = [
  "LOGIN",
  "FAILED_LOGIN_BURST",
  "ACCOUNT_CREATED",
  "ROLE_CHANGED",
  "ACCOUNT_DISABLED",
  "ACCOUNT_ENABLED",
  "ISSUE_REPORTED",
  "ISSUE_SUPPORTED",
  "STATUS_CHANGED",
  "ISSUE_CLOSED",
  "INFO_REQUESTED",
  "FLAG_RAISED",
  "FLAG_CLEARED",
  "FLAG_CONFIRMED",
  "PRIORITY_SET",
  "PRIORITY_CHANGED",
  "CONTRACTOR_RENAMED",
  "CONTRACTOR_PHONE_CHANGED",
  "CONTRACTOR_DISABLED",
  "CONTRACTOR_ENABLED",
  "CALENDAR_ADDED",
  "CALENDAR_CHANGED",
  "CALENDAR_DELETED",
  "JOB_ASSIGNED",
  "JOB_REASSIGNED",
  "JOB_CANCELLED",
  "DEADLINE_PAUSED",
  "DEADLINE_RESUMED",
  "DEADLINE_EXTENDED",
  "DEADLINE_SHORTENED",
  "WORK_STARTED",
  "PROGRESS_ADDED",
  "REPAIR_SUBMITTED",
  "SITE_PHOTO_ADDED",
  "FINDING_SAVED",
  "REPAIR_APPROVED",
  "REPAIR_REJECTED",
  "REPAIR_SENT_BACK",
  "VISIT_ASKED",
  "FEEDBACK_SENT",
  "OWN_APPROVAL_DISPUTED",
  "DISPUTE_DECIDED",
  "REINSPECTION_ASKED",
  "REINSPECTION_CANCELLED",
  "JOB_HANDED_OVER",
  "ACTION_REQUESTED",
  "INTERVENTION_RECORDED",
  "PASSWORD_RESET",
  "SESSION_ENDED",
  "ALL_SESSIONS_ENDED",
  "AUDIT_EXPORTED",
  "PHOTO_PUBLISHED",
  "PHOTO_UNPUBLISHED",
  "PHOTO_KEPT",
  "PHOTO_REPLACED",
  "SITE_CHECK_ASKED",
  "SITE_CHECK_CANCELLED",
  "DETAIL_ADDED",
  "REJECTION_UNDONE",
  "REJECTION_KEPT",
  "CAUSE_RECORDED",
  "CAUSE_CORRECTED",
  "DESCRIPTION_CHECKED",
  "RECORDING_DELETED",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditEntry {
  // Left out when the system acts, or when nobody is logged in.
  actor?: User;
  action: AuditAction;
  entityType:
    | "USER"
    | "ISSUE"
    | "ISSUE_SUPPORT"
    | "ISSUE_FLAG"
    | "ISSUE_PHOTO"
    | "INFO_REQUEST"
    | "SITE_CHECK"
    | "ADDED_DETAIL"
    | "PRIORITY_DECISION"
    | "CONTRACTOR"
    | "CALENDAR_PERIOD"
    | "ASSIGNMENT"
    | "PROGRESS_UPDATE"
    | "REPAIR_SUBMISSION"
    | "SITE_INSPECTION"
    | "FEEDBACK_ANSWER"
    | "DISPUTE"
    | "REINSPECTION"
    | "AUDIT_LOG";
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

export interface AuditFilter {
  from?: Date;
  // The first moment after the period.
  until?: Date;
  personId?: number;
  // The number of a citizen, who is never found by name.
  citizenId?: number;
  role?: Role | "SYSTEM";
  action?: AuditAction;
  issueId?: number;
}

export interface AuditRecord {
  id: number;
  at: Date;
  // The name is null for the system and for citizens.
  actor: { id: number | null; role: Role | "SYSTEM"; name: string | null };
  action: AuditAction;
  issueId: number | null;
  subject: {
    type: AuditEntry["entityType"];
    id: number | null;
    // Only for an account, and the name is null for a citizen.
    role: Role | null;
    name: string | null;
  };
  oldValue: string | null;
  newValue: string | null;
  reason: string | null;
  evidenceRefs: string | null;
}

interface AuditRow {
  ID: number;
  CREATED_AT: Date;
  ACTOR_ID: number | null;
  ACTOR_ROLE: Role | "SYSTEM";
  ACTOR_NAME: string | null;
  ACTION: AuditAction;
  ISSUE_ID: number | null;
  ENTITY_TYPE: AuditEntry["entityType"];
  ENTITY_ID: number | null;
  SUBJECT_ROLE: Role | null;
  SUBJECT_NAME: string | null;
  OLD_VALUE: string | null;
  NEW_VALUE: string | null;
  REASON: string | null;
  EVIDENCE_REFS: string | null;
}

// The name of a citizen stays in the database.
const nameSql = (user: string, company: string) =>
  `CASE WHEN ${user}.role <> 'CITIZEN'
        THEN NVL(${company}.company_name, ${user}.full_name) END`;

const AUDIT_SOURCE = `
  FROM audit_log l
  LEFT JOIN users a ON a.id = l.actor_id
  LEFT JOIN contractors ac ON ac.id = a.contractor_id
  LEFT JOIN users s ON s.id = l.entity_id AND l.entity_type = 'USER'
  LEFT JOIN contractors sc
    ON sc.id = s.contractor_id
    OR (l.entity_type = 'CONTRACTOR' AND sc.id = l.entity_id)`;

function auditCondition(filter: AuditFilter) {
  const conditions: string[] = [];
  const binds: Record<string, BindParameter | string | number> = {};
  const add = (
    sql: string,
    name: string,
    value: Date | string | number | undefined,
  ) => {
    if (value !== undefined) {
      conditions.push(sql);
      binds[name] = value instanceof Date ? timeBind(value) : value;
    }
  };
  add("l.created_at >= :from_time", "from_time", filter.from);
  add("l.created_at < :until_time", "until_time", filter.until);
  add("l.actor_id = :person_id", "person_id", filter.personId);
  add(
    "l.actor_id = :citizen_id AND a.role = 'CITIZEN'",
    "citizen_id",
    filter.citizenId,
  );
  add("l.actor_role = :actor_role", "actor_role", filter.role);
  add("l.action = :action", "action", filter.action);
  add("l.issue_id = :issue_id", "issue_id", filter.issueId);
  return { sql: conditions.length ? conditions.join(" AND ") : "1 = 1", binds };
}

// The newest entries come first.
export async function findAuditRecords(
  connection: Connection,
  filter: AuditFilter,
  offset: number,
  limit: number,
): Promise<AuditRecord[]> {
  const { sql, binds } = auditCondition(filter);
  const rows = await queryOn<AuditRow>(
    connection,
    `SELECT l.id, l.created_at, l.actor_id, l.actor_role,
            ${nameSql("a", "ac")} AS actor_name, l.action, l.issue_id,
            l.entity_type, l.entity_id, s.role AS subject_role,
            CASE WHEN l.entity_type = 'CONTRACTOR' THEN sc.company_name
                 ELSE ${nameSql("s", "sc")} END AS subject_name,
            l.old_value, l.new_value, l.reason, l.evidence_refs
     ${AUDIT_SOURCE}
     WHERE ${sql}
     ORDER BY l.id DESC
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { ...binds, first: offset, page_size: limit },
  );
  return rows.map((row) => ({
    id: row.ID,
    at: row.CREATED_AT,
    actor: { id: row.ACTOR_ID, role: row.ACTOR_ROLE, name: row.ACTOR_NAME },
    action: row.ACTION,
    issueId: row.ISSUE_ID,
    subject: {
      type: row.ENTITY_TYPE,
      id: row.ENTITY_ID,
      role: row.SUBJECT_ROLE,
      name: row.SUBJECT_NAME,
    },
    oldValue: row.OLD_VALUE,
    newValue: row.NEW_VALUE,
    reason: row.REASON,
    evidenceRefs: row.EVIDENCE_REFS,
  }));
}

export async function countAuditRecords(
  connection: Connection,
  filter: AuditFilter,
): Promise<number> {
  const { sql, binds } = auditCondition(filter);
  const [row] = await queryOn<{ TOTAL: number }>(
    connection,
    `SELECT COUNT(*) AS total ${AUDIT_SOURCE} WHERE ${sql}`,
    binds,
  );
  return row.TOTAL;
}
