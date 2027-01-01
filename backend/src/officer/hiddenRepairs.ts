import type { RepairSubmission } from "../db/evidence";
import type { RepairVisit } from "../db/siteInspections";

// An Officer looks at the place before seeing what the contractor sent. The
// same rule in SQL is isHiddenSql in db/siteInspections.ts.
export function hiddenFrom(officerId: number, visits: RepairVisit[]) {
  return ({ id, state }: Pick<RepairSubmission, "id" | "state">): boolean =>
    state === "SUBMITTED" &&
    !visits.some(
      (visit) => visit.submissionId === id && visit.officerId === officerId,
    );
}

export function hiddenView({ id, state, receivedAt }: RepairSubmission) {
  return { id, state, receivedAt, isHidden: true as const };
}

export function photoUrls(
  issueId: number,
  photoId: number,
  base = "/officer/issues",
) {
  const path = `${base}/${issueId}/photos/${photoId}`;
  return { photoUrl: path, thumbnailUrl: `${path}/thumbnail` };
}
