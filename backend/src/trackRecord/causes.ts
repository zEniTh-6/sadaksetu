import type { Connection } from "oracledb";
import { z } from "zod";
import { insertAuditEntry } from "../db/auditLog";
import { findDisputeById } from "../db/disputes";
import { findOpenReportFlag } from "../db/issueFlags";
import { lockIssue } from "../db/issues";
import { withTransaction } from "../db/pool";
import {
  findCause,
  insertCause,
  updateCause,
  type CauseAbout,
} from "../db/repairCauses";
import type { User } from "../db/users";
import { CAUSES } from "../domain/trackRecord";
import { HttpError } from "../errors";
import { reasonField } from "../officer/reviewForms";

export const causeField = z.enum(CAUSES, `Choose one of ${CAUSES.join(", ")}`);
export const causeForm = z.strictObject({
  cause: causeField,
  // The contractor reads this.
  reason: reasonField,
});
export type CauseForm = z.infer<typeof causeForm>;

// An Officer records why a repaired pothole came back. Only an Admin can change
// it afterwards.
export async function recordRecurrenceCause(
  staff: User,
  issueId: number,
  form: CauseForm,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockIssue(connection, issueId);
    if (!issue) {
      throw new HttpError(404, "Not found");
    }
    if (issue.closure) {
      throw new HttpError(409, "This report is closed.");
    }
    // The cause can still be corrected after the flag was cleared.
    const isRecurring =
      (await findOpenReportFlag(connection, issueId, "RECURRING")) ||
      (await findCause(connection, { issueId }));
    if (!isRecurring) {
      throw new HttpError(409, "This report is not marked as recurring.");
    }
    await saveCause(connection, staff, issueId, { issueId }, form);
  });
}

// For the cause of a reopening that is missing or wrong.
export async function recordDisputeCause(
  admin: User,
  disputeId: number,
  form: CauseForm,
): Promise<void> {
  await withTransaction(async (connection) => {
    const dispute = await findDisputeById(connection, disputeId);
    if (!dispute) {
      throw new HttpError(404, "Not found");
    }
    await lockIssue(connection, dispute.issueId);
    if (!dispute.decision || dispute.decision === "DISMISSED") {
      throw new HttpError(409, "The issue was not reopened.");
    }
    await saveCause(connection, admin, dispute.issueId, { disputeId }, form);
  });
}

export async function saveCause(
  connection: Connection,
  staff: User,
  issueId: number,
  about: CauseAbout,
  form: CauseForm,
): Promise<void> {
  const known = await findCause(connection, about);
  if (known && staff.role !== "ADMIN") {
    throw new HttpError(
      409,
      "The cause is already recorded. An Admin can correct it.",
    );
  }
  if (known) {
    await updateCause(connection, known.id, form, staff.id);
  } else {
    await insertCause(connection, about, form, staff.id);
  }
  await insertAuditEntry(connection, {
    actor: staff,
    action: known ? "CAUSE_CORRECTED" : "CAUSE_RECORDED",
    entityType: "issueId" in about ? "ISSUE" : "DISPUTE",
    entityId: "issueId" in about ? about.issueId : about.disputeId,
    issueId,
    oldValue: known?.cause,
    newValue: form.cause,
    reason: form.reason,
  });
}
