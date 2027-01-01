import type { Connection } from "oracledb";
import { insertAuditEntry } from "../db/auditLog";
import {
  clearFlagBySystem,
  findOpenEscalation,
  hasSystemFlag,
  insertSystemFlag,
  type FlagSubject,
  type SystemFlag,
} from "../db/issueFlags";
import { dayInCity, type Day } from "../domain/workingDays";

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

export async function raiseDisputeFlag(
  connection: Connection,
  issueId: number,
  disputeId: number,
  reason: string,
): Promise<void> {
  const flagReason = `A citizen says the repair is not good: ${reason}`;
  const flagId = await insertSystemFlag(
    connection,
    issueId,
    "DISPUTED",
    flagReason,
  );
  await insertAuditEntry(connection, {
    action: "FLAG_RAISED",
    entityType: "ISSUE_FLAG",
    entityId: flagId,
    issueId,
    newValue: "DISPUTED",
    reason: flagReason,
    evidenceRefs: `dispute:${disputeId}`,
  });
}

export function startedLateReason(deadline: Day): string {
  return `Started late, still overdue. The deadline was ${deadline}`;
}

// Only a job that is no longer late loses the flag, so starting it is not
// enough.
export async function clearEscalation(
  connection: Connection,
  { id, issueId }: { id: number; issueId: number },
  reason: string,
): Promise<void> {
  const flagId = await findOpenEscalation(connection, id);
  if (flagId === undefined) {
    return;
  }
  await clearFlagBySystem(connection, flagId, reason);
  await insertAuditEntry(connection, {
    action: "FLAG_CLEARED",
    entityType: "ISSUE_FLAG",
    entityId: flagId,
    issueId,
    oldValue: "ESCALATED",
    reason,
  });
}

// A deadline of today is not enough, because the job could be late again
// tomorrow.
export async function clearEscalationIfMoved(
  connection: Connection,
  job: { id: number; issueId: number },
  deadline: Day,
): Promise<void> {
  if (deadline > dayInCity(new Date())) {
    await clearEscalation(connection, job, `The deadline moved to ${deadline}`);
  }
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
