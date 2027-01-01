import type { Connection } from "oracledb";
import { insertAuditEntry } from "../db/auditLog";
import {
  hasSystemFlag,
  insertSystemFlag,
  type FlagSubject,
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
  await saveFlag(connection, issueId, type, reason, { relatedIssueId });
  return true;
}

// A flag about one photo or one day of a job, so there can be many.
export async function raiseJobFlag(
  connection: Connection,
  issueId: number,
  type: SystemFlag,
  reason: string,
  subject: FlagSubject & { assignmentId: number },
): Promise<void> {
  await saveFlag(connection, issueId, type, reason, subject);
}

async function saveFlag(
  connection: Connection,
  issueId: number,
  type: SystemFlag,
  reason: string,
  subject: FlagSubject,
): Promise<void> {
  const flagId = await insertSystemFlag(
    connection,
    issueId,
    type,
    reason,
    subject,
  );
  await insertAuditEntry(connection, {
    action: "FLAG_RAISED",
    entityType: "ISSUE_FLAG",
    entityId: flagId,
    issueId,
    newValue: type,
    reason,
    evidenceRefs: evidence(subject),
  });
}

function evidence(subject: FlagSubject): string | undefined {
  const { relatedIssueId, progressUpdateId, submissionId, inspectionId } =
    subject;
  if (relatedIssueId) {
    return `issue:${relatedIssueId}`;
  }
  if (progressUpdateId) {
    return `progress:${progressUpdateId}`;
  }
  if (inspectionId) {
    return `inspection:${inspectionId}`;
  }
  return submissionId ? `submission:${submissionId}` : undefined;
}
