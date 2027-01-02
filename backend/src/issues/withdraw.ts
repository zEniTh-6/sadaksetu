import { z } from "zod";
import { insertAuditEntry } from "../db/auditLog";
import { hasDuplicates } from "../db/issueLinks";
import { lockIssue } from "../db/issues";
import { withTransaction } from "../db/pool";
import { deleteRecording } from "../db/recordings";
import type { User } from "../db/users";
import { closeIssue } from "../domain/issueStatus";
import { HttpError } from "../errors";

const REASONS = {
  WRONG_PLACE: "The place was wrong",
  SENT_BY_MISTAKE: "Sent by mistake",
  ALREADY_FIXED: "The problem is already fixed",
  OTHER: "Another reason",
};

export const withdrawForm = z
  .strictObject({
    reason: z.enum(
      Object.keys(REASONS) as (keyof typeof REASONS)[],
      `Choose one of ${Object.keys(REASONS).join(", ")}`,
    ),
    details: z
      .string()
      .trim()
      .max(900, "Use at most 900 characters")
      .default(""),
  })
  .refine((form) => form.reason !== "OTHER" || form.details !== "", {
    path: ["details"],
    message: "Describe the reason",
  })
  .transform(({ reason, details }) =>
    reason === "OTHER"
      ? details
      : [REASONS[reason], details].filter(Boolean).join(": "),
  );

// Sending it again changes nothing. The lock makes an Officer who reviews the
// report at the same moment wait for this, or this for the Officer.
export async function withdrawReport(
  citizen: User,
  issueId: number,
  reason: string,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockIssue(connection, issueId);
    if (!issue || issue.reporterId !== citizen.id) {
      throw new HttpError(404, "Not found");
    }
    if (issue.closure?.type === "WITHDRAWN") {
      return;
    }
    if (issue.closure || issue.status !== "REPORTED") {
      throw new HttpError(
        409,
        "SMKC has already reviewed this report, so it cannot be withdrawn.",
        "ISSUE_CHANGED",
      );
    }
    if (await hasDuplicates(connection, issueId)) {
      throw new HttpError(
        409,
        "The report of another person is joined with yours, so it cannot be withdrawn.",
      );
    }
    await closeIssue(connection, citizen, issueId, "WITHDRAWN", reason);
    if (await deleteRecording(connection, issueId)) {
      await insertAuditEntry(connection, {
        action: "RECORDING_DELETED",
        entityType: "ISSUE",
        entityId: issueId,
        issueId,
      });
    }
  });
}
