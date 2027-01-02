import { z } from "zod";
import type { ReportConfig } from "../config";
import { deleteTextScores } from "../db/aiResults";
import { insertAuditEntry } from "../db/auditLog";
import { lockIssue } from "../db/issues";
import { insertJob } from "../db/jobs";
import { withTransaction } from "../db/pool";
import { saveCheckedText } from "../db/recordings";
import type { User } from "../db/users";
import { HttpError } from "../errors";
import { descriptionField } from "../issues/reportForm";

export const descriptionForm = z.strictObject({
  description: descriptionField,
});

// An Officer listens to the recording and confirms or corrects its text. What a
// citizen typed or checked stays as it is. The text is not in the audit log.
export async function checkDescription(
  officer: User,
  issueId: number,
  description: string,
  { aiJobAttempts }: ReportConfig,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockIssue(connection, issueId);
    if (!issue) {
      throw new HttpError(404, "Not found");
    }
    if (issue.closure) {
      throw new HttpError(409, "This report is closed.");
    }
    if (!issue.voice || issue.voice.textState === "CITIZEN") {
      throw new HttpError(
        409,
        "The citizen wrote this description, so it cannot be changed.",
      );
    }
    await saveCheckedText(connection, issueId, description, officer.id);
    await insertAuditEntry(connection, {
      actor: officer,
      action: "DESCRIPTION_CHECKED",
      entityType: "ISSUE",
      entityId: issueId,
      issueId,
      oldValue: issue.voice.textState,
      newValue: description === issue.description ? "CONFIRMED" : "CHANGED",
    });
    // Compared with the other reports only now, or again.
    await deleteTextScores(connection, issueId);
    await insertJob(connection, "COMPARE_TEXTS", issueId, aiJobAttempts);
  });
}
