import { insertAuditEntry } from "../db/auditLog";
import { findDuplicateLinks } from "../db/issueLinks";
import {
  hasSupport,
  insertSupport,
  isAlreadySupported,
} from "../db/issueSupports";
import { lockIssue, type Issue } from "../db/issues";
import { withTransaction } from "../db/pool";
import type { User } from "../db/users";
import { isActive } from "../domain/issueStatus";
import { HttpError } from "../errors";

// The answer can arrive long after the citizen gave it. If the issue was linked
// to another one in the meantime, the support counts for that one.
export async function saveSupport(
  issueId: number,
  citizen: User,
): Promise<{ issueId: number; isNew: boolean }> {
  const { duplicateOf } = await findDuplicateLinks(issueId);
  const mainId = duplicateOf ?? issueId;
  try {
    const isNew = await withTransaction(async (connection) => {
      // Locked, so that an Officer cannot close them at the same moment. The
      // lower id comes first, as when two issues are linked.
      const locked = new Map<number, Issue | undefined>();
      for (const id of [issueId, mainId].sort((a, b) => a - b)) {
        locked.set(id, locked.get(id) ?? (await lockIssue(connection, id)));
      }
      const issue = locked.get(issueId);
      if (issue?.reporterId === citizen.id) {
        throw ownReport();
      }
      // Citizens never see an issue that was not accepted.
      if (!issue || issue.status === "REPORTED") {
        throw new HttpError(404, "Not found");
      }
      const main = locked.get(mainId)!;
      if (await hasSupport(connection, mainId, citizen.id)) {
        return false;
      }
      if (main.reporterId === citizen.id) {
        throw ownReport();
      }
      if (!isActive(main)) {
        throw new HttpError(
          409,
          main.closure
            ? "SMKC has closed this report."
            : "SMKC has already repaired this problem.",
          "ISSUE_CLOSED",
        );
      }
      const supportId = await insertSupport(connection, mainId, citizen.id);
      await insertAuditEntry(connection, {
        actor: citizen,
        action: "ISSUE_SUPPORTED",
        entityType: "ISSUE_SUPPORT",
        entityId: supportId,
        issueId: mainId,
      });
      return true;
    });
    return { issueId: mainId, isNew };
  } catch (error) {
    if (isAlreadySupported(error)) {
      return { issueId: mainId, isNew: false };
    }
    throw error;
  }
}

function ownReport(): HttpError {
  return new HttpError(409, "You reported this problem yourself.");
}
