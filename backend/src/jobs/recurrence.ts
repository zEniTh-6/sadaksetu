import type { ReportConfig } from "../config";
import { findApprovedRepairsIn } from "../db/evidence";
import { lockIssue } from "../db/issues";
import { boxAround } from "../domain/geo";
import { isActive } from "../domain/issueStatus";
import { findRecurrence } from "../domain/recurrence";
import { raiseSystemFlag } from "../issues/systemFlags";
import type { JobHandlers } from "./runJobs";

const repairDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

export function recurrenceCheck({
  recurrence,
}: Pick<ReportConfig, "recurrence">): JobHandlers {
  return {
    FIND_RELATED: async (connection, issueId) => {
      const issue = await lockIssue(connection, issueId);
      if (!issue) {
        throw new Error("The issue does not exist");
      }
      if (!isActive(issue)) {
        return "not needed";
      }
      const repairs = await findApprovedRepairsIn(
        connection,
        boxAround(issue, recurrence.radiusM),
      );
      const earlier = findRecurrence(issue, repairs, recurrence);
      if (!earlier) {
        return "no recent repair nearby";
      }
      const isNew = await raiseSystemFlag(
        connection,
        issueId,
        "RECURRING",
        `Repaired on ${repairDate.format(earlier.resolvedAt)}, ${Math.round(earlier.distanceM)} m away`,
        { relatedIssueId: earlier.issueId },
      );
      return isNew ? "raised RECURRING" : "no new flags";
    },
  };
}
