import { findCardFacts, type CardFacts } from "../db/feed";
import { findSupportEvidence } from "../db/issueSupports";
import type { Issue } from "../db/issues";
import { withConnection } from "../db/pool";
import { findPublicPhotos } from "../db/publicPhotos";
import { distanceM, type Location } from "../domain/geo";
import { issueReference, publicPhotoUrl } from "../issues/views";

export type OfficialUpdate =
  | "REPORTED"
  | "ACCEPTED"
  | "PLANNED"
  | "REPAIR_STARTED"
  | "REPAIR_SENT"
  | "REOPENED"
  | "RESOLVED"
  | "CHECKED_AGAIN";

// Every citizen may see these, so they never say who reported the issue, what
// that person or an Officer wrote, or who repairs it.
export function feedCards(
  issues: Issue[],
  citizenId: number,
  from: Location | undefined,
) {
  const ids = issues.map(({ id }) => id);
  return withConnection(async (connection) => {
    const facts = await findCardFacts(connection, ids, citizenId);
    const people = await findSupportEvidence(connection, ids, 0);
    const photos = await findPublicPhotos(connection, ids);
    return issues.map((issue) => {
      const own = facts.get(issue.id)!;
      const { before, after } = photos.get(issue.id) ?? {};
      const isResolved = issue.status === "RESOLVED";
      return {
        id: issue.id,
        reference: issueReference(issue.id),
        status: issue.status,
        isBeingChecked: issue.isBeingChecked,
        wardNumber: issue.wardNumber,
        latitude: issue.latitude,
        longitude: issue.longitude,
        distanceM: from ? Math.round(distanceM(from, issue)) : null,
        createdAt: issue.createdAt,
        resolvedAt: isResolved ? issue.statusChangedAt : null,
        peopleAffected: people.get(issue.id)!.people,
        photos: {
          before: publicPhotoUrl(issue.id, before),
          after: publicPhotoUrl(issue.id, after),
        },
        update: readUpdate(issue, own),
        isOwn: issue.reporterId === citizenId,
        isSupported: own.isSupported,
        canAnswer:
          isResolved &&
          own.isAsked &&
          issue.feedbackUntil !== null &&
          new Date() < issue.feedbackUntil,
      };
    });
  });
}

export function readUpdate(
  issue: Pick<Issue, "status" | "statusChangedAt" | "repairRound">,
  facts: Pick<
    CardFacts,
    "assignedAt" | "startedAt" | "repairSentAt" | "disputedAt"
  >,
): { type: OfficialUpdate; at: Date } {
  const { assignedAt, startedAt, repairSentAt, disputedAt } = facts;
  const since = issue.statusChangedAt;
  switch (issue.status) {
    case "REPORTED":
      return { type: "REPORTED", at: since };
    case "ACKNOWLEDGED":
      if (assignedAt) {
        return { type: "PLANNED", at: assignedAt };
      }
      return {
        type: issue.repairRound > 1 ? "REOPENED" : "ACCEPTED",
        at: since,
      };
    case "IN_PROGRESS":
      if (repairSentAt) {
        return { type: "REPAIR_SENT", at: repairSentAt };
      }
      return !startedAt && issue.repairRound > 1
        ? { type: "REOPENED", at: since }
        : { type: "REPAIR_STARTED", at: startedAt ?? since };
    case "RESOLVED":
      return disputedAt
        ? { type: "CHECKED_AGAIN", at: disputedAt }
        : { type: "RESOLVED", at: since };
  }
}
