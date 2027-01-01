import type { AuditEntry } from "@/lib/auditLog";
import { messages } from "@/messages";

const { auditLog } = messages;

export function describeActor({ actor }: Pick<AuditEntry, "actor">): string {
  if (actor.role === "SYSTEM") {
    return auditLog.system;
  }
  return actor.role === "CITIZEN"
    ? auditLog.citizenOf(actor.id)
    : `${actor.name} (${auditLog.roles[actor.role]})`;
}

// Whom or what the entry is about, apart from the report.
export function describeSubject({ subject }: AuditEntry): string | null {
  const { type, id, role, name } = subject;
  if (role === "CITIZEN") {
    return auditLog.citizenOf(id);
  }
  if (role) {
    return `${name} (${auditLog.roles[role]})`;
  }
  const label = auditLog.subjects[type];
  return label ? `${label} ${id ?? ""}`.trim() : null;
}

export function describeChange({
  oldValue,
  newValue,
}: Pick<AuditEntry, "oldValue" | "newValue">): string {
  return auditLog.change(oldValue, newValue);
}
