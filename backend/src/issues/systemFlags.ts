import type { Connection } from "oracledb";
import { insertAuditEntry } from "../db/auditLog";
import {
  hasSystemFlag,
  insertSystemFlag,
  type SystemFlag,
} from "../db/issueFlags";

// Each check raises its flag once. If a person has cleared it, it stays
// cleared.
export async function raiseSystemFlag(
  connection: Connection,
  issueId: number,
  type: SystemFlag,
  reason: string,
  relatedIssueId?: number,
): Promise<boolean> {
  if (await hasSystemFlag(connection, issueId, type)) {
    return false;
  }
  const flagId = await insertSystemFlag(
    connection,
    issueId,
    type,
    reason,
    relatedIssueId,
  );
  await insertAuditEntry(connection, {
    action: "FLAG_RAISED",
    entityType: "ISSUE_FLAG",
    entityId: flagId,
    issueId,
    newValue: type,
    reason,
    evidenceRefs: relatedIssueId ? `issue:${relatedIssueId}` : undefined,
  });
  return true;
}
