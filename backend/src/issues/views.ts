import { findAiCheck } from "../db/aiResults";
import { findApprovedRepairsIn } from "../db/evidence";
import { findOpenFlags, type OpenFlag } from "../db/issueFlags";
import { findReplacedPhotos, findReportPhotoDetails } from "../db/issuePhotos";
import { findStatusChanges, type Issue } from "../db/issues";
import { withConnection } from "../db/pool";
import { findRecordingDetails } from "../db/recordings";
import { findCause } from "../db/repairCauses";
import { findUserById, type User } from "../db/users";
import { boxAround, distanceM, type Location } from "../domain/geo";
import { shownText } from "../domain/recordings";
import { repairsBefore, type RecurrenceConfig } from "../domain/recurrence";

export function issueSummary(issue: Issue) {
  return {
    id: issue.id,
    reference: issueReference(issue.id),
    status: issue.status,
    description: shownText(issue),
    voice: issue.voice,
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

export async function staffView(
  issue: Issue,
  viewer: User,
  recurrence: RecurrenceConfig,
) {
  const reporter = await findUserById(issue.reporterId);
  const flags = (
    await findOpenFlags(
      [issue.id],
      viewer.role === "OFFICER" ? viewer.id : undefined,
    )
  ).get(issue.id)!;
  const photoBase =
    viewer.role === "OFFICER" ? "officer/issues" : "admin/repairs";
  return {
    ...(await reporterView(issue)),
    reporter: reporter && {
      id: reporter.id,
      fullName: reporter.fullName,
      phone: reporter.phone,
    },
    photo: await findReportPhotoDetails(issue.id),
    earlierPhotos: (await findReplacedPhotos(issue.id)).map((photo) => ({
      ...photo,
      photoUrl: `/${photoBase}/${issue.id}/photos/${photo.id}`,
    })),
    aiCheck: await findAiCheck(issue.id),
    recurrence: await recurrenceView(issue, flags, recurrence),
    recording: issue.voice
      ? { ...issue.voice, ...(await findRecordingDetails(issue.id)) }
      : null,
    flags,
  };
}

// The earlier repair behind an open RECURRING flag. Only staff may see the
// contractor.
async function recurrenceView(
  issue: Issue,
  flags: OpenFlag[],
  config: RecurrenceConfig,
) {
  const earlierId = flags.find(
    ({ type }) => type === "RECURRING",
  )?.relatedIssueId;
  if (!earlierId) {
    return null;
  }
  const found = await withConnection((connection) =>
    findApprovedRepairsIn(connection, boxAround(issue, config.radiusM)),
  );
  const repairs = repairsBefore(issue, found, config);
  const earlier = repairs.find(({ issueId }) => issueId === earlierId);
  if (!earlier) {
    return null;
  }
  return {
    issueId: earlierId,
    reference: issueReference(earlierId),
    resolvedAt: earlier.resolvedAt,
    contractor: earlier.contractor,
    distanceM: Math.round(earlier.distanceM),
    // Of any issue this close, so they can be different potholes.
    repairCount: repairs.length,
    cause: await withConnection((connection) =>
      findCause(connection, { issueId: issue.id }),
    ),
    radiusM: config.radiusM,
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
