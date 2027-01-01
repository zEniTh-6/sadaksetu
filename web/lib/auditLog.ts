import { messages } from "@/messages";
import { getJson, postForFile } from "./api";
import type { User } from "./user";

export type AuditAction = keyof typeof messages.auditLog.actions;
export type ActorRole = User["role"] | "SYSTEM";

export interface AuditEntry {
  id: number;
  at: string;
  // The name is null for the system and for citizens.
  actor: { id: number | null; role: ActorRole; name: string | null };
  action: AuditAction;
  issueId: number | null;
  reference: string | null;
  subject: {
    type: string;
    id: number | null;
    role: User["role"] | null;
    name: string | null;
  };
  oldValue: string | null;
  newValue: string | null;
  reason: string | null;
  evidenceRefs: string | null;
}

export interface AuditFilter {
  from?: string;
  to?: string;
  person?: string;
  citizen?: string;
  role?: ActorRole;
  action?: AuditAction;
  issue?: string;
}

export function getAuditLog(filter: AuditFilter, page: number) {
  const query = new URLSearchParams({ ...filter, page: String(page) });
  return getJson<{
    entries: AuditEntry[];
    total: number;
    page: number;
    pageSize: number;
  }>(`/admin/audit-log?${query}`);
}

export function exportAuditLog(filter: AuditFilter): Promise<Blob> {
  return postForFile("/admin/audit-log/export", filter);
}
