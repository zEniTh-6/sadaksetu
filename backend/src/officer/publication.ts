import { insertAuditEntry } from "../db/auditLog";
import { isPhotoHidden } from "../db/issuePhotos";
import { lockIssue, type Issue } from "../db/issues";
import { withTransaction } from "../db/pool";
import {
  findPhotoContent,
  findPhotoToMark,
  setPublicCopy,
  type PhotoToMark,
} from "../db/publicPhotos";
import type { User } from "../db/users";
import { HttpError } from "../errors";
import { createPublicCopy } from "../issues/publicCopy";

export async function publishPhoto(
  officer: User,
  issueId: number,
  photoId: number,
): Promise<void> {
  await refuseHidden(officer, issueId, photoId);
  const content = await findPhotoContent(issueId, photoId);
  if (!content) {
    throw new HttpError(404, "Not found");
  }
  const copy = await createPublicCopy(content);
  await changeMark(officer, issueId, photoId, copy);
}

export async function unpublishPhoto(
  officer: User,
  issueId: number,
  photoId: number,
  reason: string,
): Promise<void> {
  await refuseHidden(officer, issueId, photoId);
  await changeMark(officer, issueId, photoId, null, reason);
}

async function refuseHidden(
  officer: User,
  issueId: number,
  photoId: number,
): Promise<void> {
  if (await isPhotoHidden(officer.id, issueId, photoId)) {
    throw new HttpError(403, "Take your own site photo first.");
  }
}

function changeMark(
  officer: User,
  issueId: number,
  photoId: number,
  copy: Buffer | null,
  reason?: string,
): Promise<void> {
  return withTransaction(async (connection) => {
    // Locked, so that an Admin cannot reject the repair at the same moment.
    const issue = await lockIssue(connection, issueId);
    const photo =
      issue && (await findPhotoToMark(connection, issueId, photoId));
    if (!photo) {
      throw new HttpError(404, "Not found");
    }
    if (photo.isPublic === (copy !== null)) {
      return;
    }
    if (copy) {
      refuseUnfit(issue, photo);
    }
    await setPublicCopy(connection, photoId, copy);
    await insertAuditEntry(connection, {
      actor: officer,
      action: copy ? "PHOTO_PUBLISHED" : "PHOTO_UNPUBLISHED",
      entityType: "ISSUE_PHOTO",
      entityId: photoId,
      issueId,
      reason,
      evidenceRefs: `photo:${photoId}`,
    });
  });
}

function refuseUnfit(issue: Issue, photo: PhotoToMark): void {
  if (issue.closure) {
    throw new HttpError(409, "This report is closed.");
  }
  if (photo.submissionState === "REJECTED") {
    throw new HttpError(
      409,
      "Photos of a rejected repair can never be published.",
    );
  }
  if (photo.kind === "INSPECTION" && photo.finding !== "REPAIRED") {
    throw new HttpError(
      409,
      "Only photos of a visit with the finding Repaired can be published.",
    );
  }
}
