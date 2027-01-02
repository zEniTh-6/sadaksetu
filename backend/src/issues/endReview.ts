import type { Connection } from "oracledb";
import { insertAuditEntry } from "../db/auditLog";
import { clearFlag, findOpenReportFlag } from "../db/issueFlags";
import { insertNotification } from "../db/notifications";
import {
  cancelSiteCheck,
  findCheckVisits,
  findOpenCheckOf,
} from "../db/siteChecks";
import type { User } from "../db/users";

// A report that was decided, or withdrawn, needs no check and no answer any
// more.
export async function endReview(
  connection: Connection,
  actor: User,
  issueId: number,
  reason: string,
): Promise<void> {
  const check = await findOpenCheckOf(connection, issueId);
  if (check) {
    await cancelSiteCheck(connection, check.id, reason);
    await insertAuditEntry(connection, {
      actor,
      action: "SITE_CHECK_CANCELLED",
      entityType: "SITE_CHECK",
      entityId: check.id,
      issueId,
      reason,
    });
    const visits = await findCheckVisits(connection, [check.id]);
    for (const userId of new Set(visits.map(({ officerId }) => officerId))) {
      await insertNotification(connection, {
        userId,
        issueId,
        eventType: "SITE_CHECK_CANCELLED",
        message: reason,
      });
    }
  }
  const flagId = await findOpenReportFlag(
    connection,
    issueId,
    "PENDING_REVIEW",
  );
  if (flagId !== undefined) {
    await clearFlag(connection, flagId, actor.id, reason);
    await insertAuditEntry(connection, {
      actor,
      action: "FLAG_CLEARED",
      entityType: "ISSUE_FLAG",
      entityId: flagId,
      issueId,
      oldValue: "PENDING_REVIEW",
      reason,
    });
  }
}
