import type { Connection } from "oracledb";
import type { Config } from "../config";
import { findEvidencePhotos, findReportPhotoDetails } from "../db/issuePhotos";
import { findIssuesByIds, type Issue } from "../db/issues";
import { withConnection } from "../db/pool";
import {
  findCheckVisits,
  findChecksOfIssues,
  findOpenChecks,
  findSiteCheck,
  type SiteCheck,
} from "../db/siteChecks";
import { distanceM } from "../domain/geo";
import { isWaitTooLong } from "../domain/lateWork";
import { CHECK_REASON_NAMES } from "../domain/siteCheck";
import { otherStart } from "../domain/visitStart";
import { issueSummary } from "../issues/views";
import { loadCalendar } from "./assignments";
import { photoView } from "./verificationViews";

type Settings = Pick<Config, "verification">;

// The longest wait comes first.
export function siteCheckList(
  officerId: number,
  { alerts, deadlines }: Pick<Config, "alerts" | "deadlines">,
) {
  return withConnection(async (connection) => {
    const calendar = await loadCalendar(connection, deadlines);
    const now = new Date();
    const checks = await findOpenChecks(connection);
    const issues = await findIssuesByIds(
      connection,
      checks.map(({ issueId }) => issueId),
    );
    const visits = await findCheckVisits(
      connection,
      checks.map(({ id }) => id),
    );
    return checks.map((check) => {
      const started = visits.filter(
        ({ siteCheckId }) => siteCheckId === check.id,
      );
      return {
        ...issueSummary(issues.get(check.issueId)!),
        ...requestView(check),
        isHighRisk: check.reason === "HIGH_RISK",
        isWaitingLong: isWaitTooLong(
          check.requestedAt,
          now,
          alerts.siteCheckLimitDays,
          calendar,
        ),
        hasOwnVisit: started.some((visit) => visit.officerId === officerId),
        otherStartedAt: otherStart(started, officerId, now),
      };
    });
  });
}

function requestView({ id, reason, note, requestedAt }: SiteCheck) {
  return {
    siteCheckId: id,
    reason: CHECK_REASON_NAMES[reason],
    note,
    requestedAt,
  };
}

// For the Officer at the place. The pothole can be a little away from the pin,
// so the place of the citizen's phone is there too.
export function siteCheckView(
  officerId: number,
  id: number,
  { verification }: Settings,
) {
  return withConnection(async (connection) => {
    const check = await findSiteCheck(connection, id);
    const issue =
      check &&
      (await findIssuesByIds(connection, [check.issueId])).get(check.issueId);
    if (!issue) {
      return undefined;
    }
    const photo = await findReportPhotoDetails(issue.id);
    const device =
      photo && photo.latitude !== null && photo.longitude !== null
        ? {
            latitude: photo.latitude,
            longitude: photo.longitude,
            accuracyM: photo.accuracyM,
          }
        : null;
    return {
      ...issueSummary(issue),
      ...requestView(check),
      state: stateOf(check),
      cancelReason: check.cancelReason,
      maxSitePhotos: verification.maxSitePhotos,
      reporterPhone: device && {
        ...device,
        distanceM: Math.round(distanceM(issue, device)),
      },
      visits: await visitViews(connection, issue, [check], officerId),
    };
  });
}

function stateOf({ finishedAt, cancelledAt }: SiteCheck) {
  if (finishedAt) {
    return "FINISHED" as const;
  }
  return cancelledAt ? ("CANCELLED" as const) : ("OPEN" as const);
}

// Every check of a report, for the staff who decide about it.
export async function siteChecksOf(
  connection: Connection,
  issue: Issue,
  base?: string,
) {
  const checks = await findChecksOfIssues(connection, [issue.id]);
  const visits = await visitViews(connection, issue, checks, undefined, base);
  return checks.map((check) => ({
    ...requestView(check),
    requestedBy: check.requestedBy.fullName,
    state: stateOf(check),
    finishedAt: check.finishedAt,
    cancelledAt: check.cancelledAt,
    cancelReason: check.cancelReason,
    visits: visits.filter(({ siteCheckId }) => siteCheckId === check.id),
  }));
}

async function visitViews(
  connection: Connection,
  issue: Issue,
  checks: SiteCheck[],
  officerId?: number,
  base?: string,
) {
  const visits = await findCheckVisits(
    connection,
    checks.map(({ id }) => id),
  );
  const photos = await findEvidencePhotos(connection, issue.id);
  return visits.map(({ officerId: visitorId, officerName, ...visit }) => ({
    ...visit,
    officer: officerName,
    isOwn: visitorId === officerId,
    photos: photos
      .filter(({ inspectionId }) => inspectionId === visit.id)
      .map(photoView(issue, base)),
  }));
}
