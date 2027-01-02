import type { Connection } from "oracledb";
import type { Config } from "../config";
import { findIssueAssignments } from "../db/assignments";
import { insertAuditEntry, isAudited } from "../db/auditLog";
import {
  decideDispute,
  endReinspection,
  findIssueDisputes,
  insertReinspection,
  type Dispute,
} from "../db/disputes";
import { findSubmission } from "../db/evidence";
import {
  findFeedbackAnswers,
  findFeedbackPeople,
  insertNoResponses,
} from "../db/feedback";
import { clearFlag, findOpenDisputeFlag } from "../db/issueFlags";
import { lockIssue, type Issue } from "../db/issues";
import {
  insertNotification,
  type NotificationEvent,
} from "../db/notifications";
import { withTransaction } from "../db/pool";
import { findDisputeVisits } from "../db/siteInspections";
import { findActiveAdmins, findActiveOfficers, type User } from "../db/users";
import {
  checkSeen,
  isPending,
  type DisputeDecision,
  type SeenDispute,
} from "../domain/disputes";
import { changeStatus } from "../domain/issueStatus";
import type { Cause } from "../domain/trackRecord";
import { HttpError } from "../errors";
import { reopenJob } from "../officer/assignments";
import { mayVerify } from "../officer/verification";
import { saveCause } from "../trackRecord/causes";

type Settings = Pick<Config, "deadlines" | "verification">;

interface Decision extends SeenDispute {
  reason: string;
}

interface OpenDispute {
  issue: Issue;
  dispute: Dispute;
  // Everyone who said "not fixed" in this dispute.
  disputedBy: number[];
}

// The latest answer and finding of a dispute, as the page shows them.
export async function findLatest(
  connection: Connection,
  dispute: Dispute,
): Promise<SeenDispute> {
  const answers = await findFeedbackAnswers(
    connection,
    dispute.issueId,
    dispute.repairRound,
  );
  const ids = dispute.reinspections.map(({ id }) => id);
  const visits = (await findDisputeVisits(connection, dispute.issueId)).filter(
    (visit) => visit.finishedAt && ids.includes(visit.reinspectionId),
  );
  return {
    // Silence is added by the system and changes nothing for the Admin.
    answerId: answers.filter(({ answer }) => answer !== "NO_RESPONSE").at(-1)!
      .id,
    visitId: visits.at(-1)?.id ?? null,
  };
}

// The lock makes a second decision, or a new answer, wait for this one.
async function lockDispute(
  connection: Connection,
  issueId: number,
  seen: SeenDispute,
): Promise<OpenDispute> {
  const issue = await lockIssue(connection, issueId);
  const dispute =
    issue && (await findIssueDisputes(connection, issueId)).at(-1);
  if (!dispute) {
    throw new HttpError(404, "Not found");
  }
  if (dispute.decision) {
    throw new HttpError(409, "This dispute is already decided.");
  }
  checkSeen(seen, await findLatest(connection, dispute));
  const people = await findFeedbackPeople(
    connection,
    issueId,
    dispute.repairRound,
  );
  const answers = await findFeedbackAnswers(
    connection,
    issueId,
    dispute.repairRound,
  );
  const disputing = answers.filter(
    ({ answer, disputeId }) =>
      answer === "NOT_FIXED" && disputeId === dispute.id,
  );
  return {
    issue,
    dispute,
    disputedBy: people
      .filter(({ id }) => disputing.some(({ feedbackId }) => feedbackId === id))
      .map(({ userId }) => userId),
  };
}

export async function dismissDispute(
  admin: User,
  issueId: number,
  { reason, ...seen }: Decision,
): Promise<void> {
  await withTransaction(async (connection) => {
    const open = await lockDispute(connection, issueId, seen);
    if (open.dispute.reinspections.some(isPending)) {
      throw new HttpError(
        409,
        "An Officer still has to check this repair again. Wait for the visit, or reopen the issue.",
      );
    }
    await closeDispute(connection, admin, open, "DISMISSED", reason);
    await notifyAll(
      connection,
      issueId,
      open.disputedBy,
      "DISPUTE_DISMISSED",
      reason,
    );
  });
}

export async function reopenIssue(
  admin: User,
  issueId: number,
  {
    decision,
    reason,
    cause,
    causeReason,
    ...seen
  }: Decision & {
    decision: Exclude<DisputeDecision, "DISMISSED">;
    cause: Cause;
    causeReason: string;
  },
  settings: Settings,
): Promise<void> {
  await withTransaction(async (connection) => {
    const open = await lockDispute(connection, issueId, seen);
    const { dispute } = open;
    const submission = (await findSubmission(
      connection,
      dispute.submissionId,
    ))!;
    const job = (await findIssueAssignments(connection, issueId)).find(
      ({ id }) => id === submission.assignmentId,
    )!;
    const isSame = decision === "SAME_CONTRACTOR";

    // Reopening ends the time to answer.
    await insertNoResponses(connection, issueId, dispute.repairRound);
    await closeDispute(connection, admin, open, decision, reason);
    await saveCause(
      connection,
      admin,
      issueId,
      { disputeId: dispute.id },
      { cause, reason: causeReason },
    );
    await cancelReinspection(connection, admin, open);
    await changeStatus(
      connection,
      admin,
      issueId,
      isSame ? "IN_PROGRESS" : "ACKNOWLEDGED",
      reason,
    );
    if (isSame) {
      const reopened = (await lockIssue(connection, issueId))!;
      await reopenJob(
        connection,
        admin,
        reopened,
        job,
        reason,
        settings.deadlines,
      );
    }
    const people = await findFeedbackPeople(
      connection,
      issueId,
      dispute.repairRound,
    );
    await notifyAll(
      connection,
      issueId,
      people.map(({ userId }) => userId),
      "ISSUE_REOPENED",
      reason,
    );
    await notifyOfficer(connection, issueId, job.officerId, reason);
  });
}

export async function askForReinspection(
  admin: User,
  issueId: number,
  { reason, ...seen }: Decision,
  settings: Settings,
): Promise<void> {
  await withTransaction(async (connection) => {
    const open = await lockDispute(connection, issueId, seen);
    const { dispute, disputedBy } = open;
    if (dispute.reinspections.some(isPending)) {
      throw new HttpError(409, "An Officer was already asked to check this.");
    }
    const id = await insertReinspection(
      connection,
      dispute.id,
      admin.id,
      reason,
    );
    await insertAuditEntry(connection, {
      actor: admin,
      action: "REINSPECTION_ASKED",
      entityType: "REINSPECTION",
      entityId: id,
      issueId,
      reason,
      evidenceRefs: evidence(admin, dispute),
    });
    const officers = await findReinspectors(connection, dispute, settings);
    await notifyAll(
      connection,
      issueId,
      officers,
      "REINSPECTION_ASKED",
      reason,
    );
    await notifyAll(
      connection,
      issueId,
      disputedBy,
      "REINSPECTION_PLANNED",
      reason,
    );
  });
}

// The Officers who may check a disputed repair.
export async function findReinspectors(
  connection: Connection,
  dispute: Dispute,
  settings: Pick<Config, "verification">,
): Promise<number[]> {
  const submission = (await findSubmission(connection, dispute.submissionId))!;
  const job = (await findIssueAssignments(connection, dispute.issueId)).find(
    ({ id }) => id === submission.assignmentId,
  )!;
  return (await findActiveOfficers(connection)).filter((id) =>
    mayVerify(id, job, settings),
  );
}

// An Admin who judges their own approval is only warned, because SMKC may have
// one Admin. The log keeps that they knew.
export async function recordOwnApproval(
  admin: User,
  dispute: Dispute,
): Promise<void> {
  if (dispute.decision || dispute.approvedBy !== admin.id) {
    return;
  }
  await withTransaction(async (connection) => {
    await lockIssue(connection, dispute.issueId);
    const action = "OWN_APPROVAL_DISPUTED";
    if (!(await isAudited(connection, admin.id, action, dispute.id))) {
      await insertAuditEntry(connection, {
        actor: admin,
        action,
        entityType: "DISPUTE",
        entityId: dispute.id,
        issueId: dispute.issueId,
        evidenceRefs: `submission:${dispute.submissionId}`,
      });
    }
  });
}

async function closeDispute(
  connection: Connection,
  admin: User,
  { issue, dispute }: OpenDispute,
  decision: DisputeDecision,
  reason: string,
): Promise<void> {
  await decideDispute(connection, dispute.id, decision, admin.id, reason);
  await insertAuditEntry(connection, {
    actor: admin,
    action: "DISPUTE_DECIDED",
    entityType: "DISPUTE",
    entityId: dispute.id,
    issueId: issue.id,
    newValue: decision,
    reason,
    evidenceRefs: evidence(admin, dispute),
  });
  const flagId = await findOpenDisputeFlag(connection, issue.id);
  if (flagId === undefined) {
    return;
  }
  await clearFlag(connection, flagId, admin.id, reason);
  await insertAuditEntry(connection, {
    actor: admin,
    action: "FLAG_CLEARED",
    entityType: "ISSUE_FLAG",
    entityId: flagId,
    issueId: issue.id,
    oldValue: "DISPUTED",
    reason,
  });
}

function evidence(admin: User, dispute: Dispute): string {
  const refs = `dispute:${dispute.id},submission:${dispute.submissionId}`;
  return dispute.approvedBy === admin.id ? `${refs},own_approval` : refs;
}

async function cancelReinspection(
  connection: Connection,
  admin: User,
  { issue, dispute }: OpenDispute,
): Promise<void> {
  const pending = dispute.reinspections.find(isPending);
  if (!pending) {
    return;
  }
  const reason = "The issue was reopened";
  await endReinspection(connection, pending.id, "cancelled_at");
  await insertAuditEntry(connection, {
    actor: admin,
    action: "REINSPECTION_CANCELLED",
    entityType: "REINSPECTION",
    entityId: pending.id,
    issueId: issue.id,
    reason,
  });
  const started = (await findDisputeVisits(connection, issue.id)).filter(
    ({ reinspectionId }) => reinspectionId === pending.id,
  );
  await notifyAll(
    connection,
    issue.id,
    started.map(({ officerId }) => officerId),
    "REINSPECTION_CANCELLED",
    reason,
  );
}

async function notifyOfficer(
  connection: Connection,
  issueId: number,
  officerId: number,
  reason: string,
): Promise<void> {
  if ((await findActiveOfficers(connection)).includes(officerId)) {
    await notifyAll(connection, issueId, [officerId], "JOB_REOPENED", reason);
    return;
  }
  await notifyAll(
    connection,
    issueId,
    await findActiveAdmins(connection),
    "OFFICER_NEEDED",
    "The issue was reopened. The responsible Officer is no longer active, so the job needs a new one.",
  );
}

async function notifyAll(
  connection: Connection,
  issueId: number,
  userIds: number[],
  eventType: NotificationEvent,
  message: string,
): Promise<void> {
  for (const userId of userIds) {
    await insertNotification(connection, {
      userId,
      issueId,
      eventType,
      message,
    });
  }
}
