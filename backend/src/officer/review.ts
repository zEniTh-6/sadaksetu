import type { Connection } from "oracledb";
import { insertAuditEntry } from "../db/auditLog";
import { findEntityByRequestId, insertRequestId } from "../db/idempotencyKeys";
import { insertInfoRequest } from "../db/infoRequests";
import {
  clearFlag,
  confirmFlag,
  insertUserFlag,
  lockOpenFlag,
  type OpenFlag,
} from "../db/issueFlags";
import { confirmDuplicateLink, hasDuplicates } from "../db/issueLinks";
import { lockIssue, type Issue } from "../db/issues";
import { copySupports } from "../db/issueSupports";
import { insertNotification } from "../db/notifications";
import { withTransaction } from "../db/pool";
import { lockUser, type User } from "../db/users";
import { distanceM } from "../domain/geo";
import { changeStatus, closeIssue, isActive } from "../domain/issueStatus";
import { HttpError } from "../errors";

const ADMIN_FLAGS = [
  "ESCALATED",
  "DISPUTED",
  "REPAIR_MISMATCH",
  "DAMAGE_VISIBLE",
];

export async function acceptIssue(
  officer: User,
  issueId: number,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await changeStatus(
      connection,
      officer,
      issueId,
      "ACKNOWLEDGED",
    );
    await insertNotification(connection, {
      userId: issue.reporterId,
      issueId,
      eventType: "ISSUE_ACCEPTED",
    });
  });
}

export async function rejectIssue(
  officer: User,
  issueId: number,
  reason: string,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await closeIssue(
      connection,
      officer,
      issueId,
      "REJECTED",
      reason,
    );
    await insertNotification(connection, {
      userId: issue.reporterId,
      issueId,
      eventType: "ISSUE_REJECTED",
      message: reason,
    });
  });
}

export async function linkDuplicate(
  officer: User,
  issueId: number,
  mainIssueId: number,
  reason: string,
): Promise<void> {
  if (issueId === mainIssueId) {
    throw new HttpError(400, "An issue cannot be a duplicate of itself.");
  }
  await withTransaction(async (connection) => {
    const { issue, mainIssue } = await lockPair(
      connection,
      issueId,
      mainIssueId,
    );
    if (!mainIssue || !isActive(mainIssue)) {
      throw new HttpError(409, "The main issue is not an active issue.");
    }
    if (await hasDuplicates(connection, issueId)) {
      throw new HttpError(
        409,
        "Other reports are linked to this issue, so it cannot be a duplicate.",
      );
    }

    const copied = await copySupports(connection, issueId, mainIssueId);
    await closeIssue(
      connection,
      officer,
      issueId,
      "DUPLICATE",
      reason,
      `issue:${mainIssueId},supports:${copied}`,
    );
    await confirmDuplicateLink(connection, {
      issueId,
      mainIssueId,
      distanceM: distanceM(issue, mainIssue),
      decidedBy: officer.id,
      reason,
    });
    await insertNotification(connection, {
      userId: issue.reporterId,
      issueId,
      eventType: "ISSUE_DUPLICATE",
      message: reason,
    });
  });
}

export async function requestInfo(
  officer: User,
  issueId: number,
  message: string,
  clientRequestId: string,
): Promise<{ isNew: boolean }> {
  return withTransaction(async (connection) => {
    await lockUser(connection, officer.id);
    const earlier = await findEntityByRequestId(
      connection,
      officer.id,
      clientRequestId,
      "INFO_REQUEST",
    );
    if (earlier !== undefined) {
      return { isNew: false };
    }

    const issue = await lockExistingIssue(connection, issueId);
    if (issue.closure || issue.status !== "REPORTED") {
      throw new HttpError(
        409,
        "Information can only be requested while an issue is being reviewed.",
      );
    }
    const requestId = await insertInfoRequest(
      connection,
      issueId,
      officer.id,
      message,
    );
    await insertRequestId(
      connection,
      officer.id,
      clientRequestId,
      "INFO_REQUEST",
      requestId,
    );
    await insertUserFlag(
      connection,
      issueId,
      "PENDING_REVIEW",
      "Waiting for information from the citizen",
      officer.id,
    );
    await insertNotification(connection, {
      userId: issue.reporterId,
      issueId,
      eventType: "INFO_REQUESTED",
      message,
    });
    await insertAuditEntry(connection, {
      actor: officer,
      action: "INFO_REQUESTED",
      entityType: "INFO_REQUEST",
      entityId: requestId,
      issueId,
      newValue: "PENDING_REVIEW",
      reason: message,
    });
    return { isNew: true };
  });
}

export async function clearIssueFlag(
  officer: User,
  issueId: number,
  flagId: number,
  reason: string,
): Promise<void> {
  await withTransaction(async (connection) => {
    const flag = await lockReviewableFlag(
      connection,
      issueId,
      flagId,
      officer.id,
    );
    await clearFlag(connection, flagId, officer.id, reason);
    await insertAuditEntry(connection, {
      actor: officer,
      action: "FLAG_CLEARED",
      entityType: "ISSUE_FLAG",
      entityId: flagId,
      issueId,
      oldValue: flag.type,
      reason,
    });
  });
}

export async function confirmIssueFlag(
  officer: User,
  issueId: number,
  flagId: number,
  reason: string,
): Promise<void> {
  await withTransaction(async (connection) => {
    const flag = await lockReviewableFlag(
      connection,
      issueId,
      flagId,
      officer.id,
    );
    if (flag.type === "VALIDATION_PENDING") {
      throw new HttpError(409, "This check has not finished yet.");
    }
    if (flag.confirmation) {
      throw new HttpError(409, "This flag is already confirmed.");
    }
    await confirmFlag(connection, flagId, officer.id, reason);
    await insertAuditEntry(connection, {
      actor: officer,
      action: "FLAG_CONFIRMED",
      entityType: "ISSUE_FLAG",
      entityId: flagId,
      issueId,
      newValue: flag.type,
      reason,
    });
  });
}

async function lockReviewableFlag(
  connection: Connection,
  issueId: number,
  flagId: number,
  officerId: number,
): Promise<OpenFlag> {
  const flag = await lockOpenFlag(connection, issueId, flagId, officerId);
  if (!flag) {
    throw new HttpError(404, "This issue has no such open flag.");
  }
  if (ADMIN_FLAGS.includes(flag.type)) {
    throw new HttpError(403, "Only an Admin may decide about this flag.");
  }
  return flag;
}

// Always the lower id first, so that two Officers linking the same two issues
// to each other cannot block one another.
async function lockPair(
  connection: Connection,
  issueId: number,
  mainIssueId: number,
): Promise<{ issue: Issue; mainIssue: Issue | undefined }> {
  if (issueId < mainIssueId) {
    const issue = await lockExistingIssue(connection, issueId);
    return { issue, mainIssue: await lockIssue(connection, mainIssueId) };
  }
  const mainIssue = await lockIssue(connection, mainIssueId);
  return { issue: await lockExistingIssue(connection, issueId), mainIssue };
}

async function lockExistingIssue(
  connection: Connection,
  issueId: number,
): Promise<Issue> {
  const issue = await lockIssue(connection, issueId);
  if (!issue) {
    throw new HttpError(404, "Not found");
  }
  return issue;
}
