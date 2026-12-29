import oracledb, { type Connection } from "oracledb";
import type { Role, User } from "./users";

export type AuditAction =
  | "LOGIN"
  | "FAILED_LOGIN_BURST"
  | "ACCOUNT_CREATED"
  | "ROLE_CHANGED"
  | "ACCOUNT_DISABLED"
  | "ACCOUNT_ENABLED";

export interface AuditEntry {
  // Left out when the system acts, or when nobody is logged in.
  actor?: User;
  action: AuditAction;
  userId?: number;
  oldValue?: Role;
  newValue?: Role;
  evidenceRefs?: string;
}

// The log is append-only: this module must never get an update or a delete.
export async function insertAuditEntry(
  connection: Connection,
  entry: AuditEntry,
): Promise<void> {
  await connection.execute(
    `INSERT INTO audit_log (actor_id, actor_role, action, entity_type, entity_id,
                            old_value, new_value, evidence_refs, created_at)
     VALUES (:actor_id, :actor_role, :action, 'USER', :entity_id,
             :old_value, :new_value, :evidence_refs,
             SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      actor_id: { val: entry.actor?.id ?? null, type: oracledb.NUMBER },
      actor_role: entry.actor?.role ?? "SYSTEM",
      action: entry.action,
      entity_id: { val: entry.userId ?? null, type: oracledb.NUMBER },
      old_value: entry.oldValue ?? null,
      new_value: entry.newValue ?? null,
      evidence_refs: entry.evidenceRefs ?? null,
    },
  );
}
