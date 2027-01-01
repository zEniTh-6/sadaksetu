import type { Connection } from "oracledb";
import type { DeadlineConfig, VerificationConfig } from "../config";
import {
  completeAssignment,
  findOpenAssignment,
  insertDeadlineEvent,
  type Assignment,
} from "../db/assignments";
import { insertAuditEntry } from "../db/auditLog";
import {
  decideSubmission,
  findLastSubmission,
  type SubmissionToDecide,
} from "../db/evidence";
import { insertFeedbackList } from "../db/feedback";
import {
  clearFlag,
  findOpenDamageFlags,
  findOpenRepairMismatch,
} from "../db/issueFlags";
import { lockIssue, setFeedbackEnd, type Issue } from "../db/issues";
import { findSupporters } from "../db/issueSupports";
import {
  insertNotification,
  type NotificationEvent,
} from "../db/notifications";
import { withTransaction } from "../db/pool";
import {
  askForRevisit,
  findSubmissionVisits,
  type RepairVisit,
} from "../db/siteInspections";
import type { User } from "../db/users";
import { deadlineAfterResume, readClock } from "../domain/deadlineClock";
import { changeStatus } from "../domain/issueStatus";
import { checkApproval, checkDecision } from "../domain/repairDecision";
import { HttpError } from "../errors";
import { clearEscalation, clearEscalationIfMoved } from "../issues/systemFlags";
import {
  currentDeadline,
  loadCalendar,
  noWorkingDay,
} from "../officer/assignments";
import { refuseDecided } from "../officer/verification";

interface Decision {
  visitId: number;
  reason: string;
}

interface CheckedRepair {
  issue: Issue;
  submission: SubmissionToDecide;
  job: Assignment;
  visits: RepairVisit[];
  // The visit that the Admin decides on.
  visit: RepairVisit;
  mismatchId: number | undefined;
}

// The lock makes a second decision, or a new finding, wait for this one.
async function lockCheckedRepair(
  connection: Connection,
  issueId: number,
  visitId: number,
): Promise<CheckedRepair> {
  const issue = await lockIssue(connection, issueId);
  const submission = issue && (await findLastSubmission(connection, issueId));
  if (!submission) {
    throw new HttpError(404, "Not found");
  }
  refuseDecided(submission);
  const visits = await findSubmissionVisits(connection, submission.id);
  return {
    issue,
    submission,
    job: (await findOpenAssignment(connection, issueId))!,
    visits,
    visit: checkDecision(visits, visitId),
    mismatchId: await findOpenRepairMismatch(connection, submission.id),
  };
}

export async function approveRepair(
  admin: User,
  issueId: number,
  { visitId, reason }: { visitId: number; reason?: string },
  settings: { deadlines: DeadlineConfig; verification: VerificationConfig },
): Promise<void> {
  await withTransaction(async (connection) => {
    const repair = await lockCheckedRepair(connection, issueId, visitId);
    const { issue, job, submission, visits, mismatchId } = repair;
    checkApproval(visits, mismatchId !== undefined, reason);

    await decideSubmission(connection, submission.id, {
      state: "APPROVED",
      visitId,
      adminId: admin.id,
      reason,
    });
    await auditDecision(connection, admin, repair, "REPAIR_APPROVED", reason);
    await closeRepairFlags(
      connection,
      admin,
      repair,
      "The repair was approved",
    );
    // Without the reason, because citizens see the status history.
    await changeStatus(connection, admin, issueId, "RESOLVED");
    await setFeedbackEnd(
      connection,
      issueId,
      settings.verification.feedbackWindowDays,
    );
    // The time the contractor was done, not the time of this decision.
    const { isOverdue } = readClock(
      job.events,
      submission.sentAt,
      issue.priority!,
      await loadCalendar(connection, settings.deadlines),
    );
    await completeAssignment(connection, job.id, submission.sentAt, !isOverdue);
    await clearEscalation(connection, job, "The issue was resolved");
    await askCitizens(connection, issue);
    await notifyResult(connection, repair, "REPAIR_APPROVED");
  });
}

// A repair that is partly done goes back to be finished. It is stored as
// rejected too, and the finding tells the two apart.
export async function rejectRepair(
  admin: User,
  issueId: number,
  { visitId, reason }: Decision,
  settings: { deadlines: DeadlineConfig },
): Promise<void> {
  await withTransaction(async (connection) => {
    const repair = await lockCheckedRepair(connection, issueId, visitId);
    const isPartlyRepaired = repair.visit.finding === "PARTLY_REPAIRED";

    await decideSubmission(connection, repair.submission.id, {
      state: "REJECTED",
      visitId,
      adminId: admin.id,
      reason,
    });
    await auditDecision(
      connection,
      admin,
      repair,
      isPartlyRepaired ? "REPAIR_SENT_BACK" : "REPAIR_REJECTED",
      reason,
    );
    await closeRepairFlags(
      connection,
      admin,
      repair,
      "The repair was rejected",
    );
    await endSubmissionPause(
      connection,
      admin,
      repair,
      // The contractor reads this next to the deadline.
      isPartlyRepaired
        ? "The repair has to be finished"
        : "The submitted repair was rejected",
      settings.deadlines,
    );
    await notifyResult(
      connection,
      repair,
      isPartlyRepaired ? "REPAIR_UNFINISHED" : "REPAIR_REJECTED",
      reason,
    );
  });
}

// The submission keeps waiting, and the deadline stays paused.
export async function askForVisit(
  admin: User,
  issueId: number,
  { visitId, reason }: Decision,
): Promise<void> {
  await withTransaction(async (connection) => {
    const { submission, visit } = await lockCheckedRepair(
      connection,
      issueId,
      visitId,
    );
    await askForRevisit(connection, visitId, admin.id, reason);
    await insertAuditEntry(connection, {
      actor: admin,
      action: "VISIT_ASKED",
      entityType: "REPAIR_SUBMISSION",
      entityId: submission.id,
      issueId,
      reason,
      evidenceRefs: `inspection:${visitId}`,
    });
    await insertNotification(connection, {
      userId: visit.officerId,
      issueId,
      eventType: "VISIT_ASKED",
      message: reason,
    });
  });
}

async function auditDecision(
  connection: Connection,
  admin: User,
  { issue, submission, visit }: CheckedRepair,
  action: "REPAIR_APPROVED" | "REPAIR_REJECTED" | "REPAIR_SENT_BACK",
  reason: string | undefined,
): Promise<void> {
  await insertAuditEntry(connection, {
    actor: admin,
    action,
    entityType: "REPAIR_SUBMISSION",
    entityId: submission.id,
    issueId: issue.id,
    oldValue: "SUBMITTED",
    newValue: action === "REPAIR_APPROVED" ? "APPROVED" : "REJECTED",
    reason,
    evidenceRefs: `inspection:${visit.id}`,
  });
}

async function closeRepairFlags(
  connection: Connection,
  admin: User,
  { issue, submission, mismatchId }: CheckedRepair,
  reason: string,
): Promise<void> {
  if (mismatchId !== undefined) {
    await closeFlag("REPAIR_MISMATCH", mismatchId);
  }
  for (const id of await findOpenDamageFlags(connection, submission.id)) {
    await closeFlag("DAMAGE_VISIBLE", id);
  }

  async function closeFlag(type: string, flagId: number): Promise<void> {
    await clearFlag(connection, flagId, admin.id, reason);
    await insertAuditEntry(connection, {
      actor: admin,
      action: "FLAG_CLEARED",
      entityType: "ISSUE_FLAG",
      entityId: flagId,
      issueId: issue.id,
      oldValue: type,
      reason,
    });
  }
}

// The list is fixed here. Who supports the issue later is not asked about this
// repair.
async function askCitizens(
  connection: Connection,
  issue: Issue,
): Promise<void> {
  const supporters = await findSupporters(connection, issue.id);
  const userIds = new Set([issue.reporterId, ...supporters]);
  await insertFeedbackList(connection, issue.id, issue.repairRound, userIds);
  for (const userId of userIds) {
    await insertNotification(connection, {
      userId,
      issueId: issue.id,
      eventType: "ISSUE_RESOLVED",
    });
  }
}

async function notifyResult(
  connection: Connection,
  { issue, job, visit }: CheckedRepair,
  eventType: NotificationEvent,
  message?: string,
): Promise<void> {
  for (const userId of [job.contractor.userId, visit.officerId]) {
    await insertNotification(connection, {
      userId,
      issueId: issue.id,
      eventType,
      message,
    });
  }
}

// A pause by an Officer goes on until the Officer ends it.
async function endSubmissionPause(
  connection: Connection,
  admin: User,
  { issue, job }: CheckedRepair,
  reason: string,
  config: DeadlineConfig,
): Promise<void> {
  const deadline =
    deadlineAfterResume(
      job.events,
      "SUBMISSION",
      new Date(),
      issue.priority!,
      await loadCalendar(connection, config),
    ) ?? noWorkingDay();
  await insertDeadlineEvent(connection, {
    assignmentId: job.id,
    type: "RESUMED",
    pauseCause: "SUBMISSION",
    deadline,
    reason,
    createdBy: admin.id,
  });
  await insertAuditEntry(connection, {
    actor: admin,
    action: "DEADLINE_RESUMED",
    entityType: "ASSIGNMENT",
    entityId: job.id,
    issueId: issue.id,
    oldValue: currentDeadline(job),
    newValue: deadline,
    reason,
  });
  await clearEscalationIfMoved(connection, job, deadline);
}
