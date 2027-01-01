import { findOpenFlags } from "../db/issueFlags";
import { findReportPhotoDetails } from "../db/issuePhotos";
import { findStatusChanges, type Issue } from "../db/issues";
import { findUserById, type User } from "../db/users";
import { distanceM, type Location } from "../domain/geo";

export function issueSummary(issue: Issue) {
  return {
    id: issue.id,
    reference: issueReference(issue.id),
    status: issue.status,
    description: issue.description,
    latitude: issue.latitude,
    longitude: issue.longitude,
    supportCount: issue.supportCount,
    closure: issue.closure,
    photoUrl: `/issues/${issue.id}/photo`,
    thumbnailUrl: thumbnailUrl(issue),
    createdAt: issue.createdAt,
    lastUpdateAt: lastUpdateAt(issue),
  };
}

// The reporter also reads that the repair is being checked again.
export function ownReportView(issue: Issue) {
  return { ...issueSummary(issue), isBeingChecked: issue.isBeingChecked };
}

export async function reporterView(issue: Issue) {
  return {
    ...ownReportView(issue),
    timeline: await findStatusChanges(issue.id),
  };
}

export async function staffView(issue: Issue, viewer: User) {
  const reporter = await findUserById(issue.reporterId);
  return {
    ...(await reporterView(issue)),
    reporter: reporter && {
      id: reporter.id,
      fullName: reporter.fullName,
      phone: reporter.phone,
    },
    photo: await findReportPhotoDetails(issue.id),
    flags: (
      await findOpenFlags(
        [issue.id],
        viewer.role === "OFFICER" ? viewer.id : undefined,
      )
    ).get(issue.id),
  };
}

// Other citizens see this, so nothing about the reporter belongs here. Without
// a photo they compare the place.
export function nearbyView(
  issue: Issue,
  from: Location,
  citizenId: number,
  publicPhotoId: number | undefined,
) {
  const isOwn = issue.reporterId === citizenId;
  return {
    id: issue.id,
    distanceM: Math.round(distanceM(from, issue)),
    latitude: issue.latitude,
    longitude: issue.longitude,
    status: issue.status,
    isOwn,
    photoUrl: isOwn
      ? thumbnailUrl(issue)
      : publicPhotoUrl(issue.id, publicPhotoId),
    createdAt: issue.createdAt,
  };
}

export function publicPhotoUrl(
  issueId: number,
  photoId: number | undefined,
): string | null {
  return photoId === undefined
    ? null
    : `/feed/issues/${issueId}/photos/${photoId}`;
}

// What citizens and staff use to talk about a report.
export function issueReference(issueId: number): string {
  return `SMKC-${String(issueId).padStart(6, "0")}`;
}

function lastUpdateAt({ statusChangedAt, closure }: Issue): Date {
  return closure && closure.closedAt > statusChangedAt
    ? closure.closedAt
    : statusChangedAt;
}

function thumbnailUrl(issue: Issue): string {
  return `/issues/${issue.id}/thumbnail`;
}
