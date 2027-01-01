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

export async function reporterView(issue: Issue) {
  return {
    ...issueSummary(issue),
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

// Other citizens see this, so nothing about the reporter belongs here.
export function nearbyView(issue: Issue, from: Location) {
  return {
    id: issue.id,
    distanceM: Math.round(distanceM(from, issue)),
    status: issue.status,
    thumbnailUrl: thumbnailUrl(issue),
    createdAt: issue.createdAt,
  };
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
