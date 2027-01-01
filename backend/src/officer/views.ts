import type { DeadlineConfig } from "../config";
import { findInfoRequests } from "../db/infoRequests";
import { findOpenFlags } from "../db/issueFlags";
import { findDuplicateLinks } from "../db/issueLinks";
import type { Issue } from "../db/issues";
import { findSupportSignals } from "../db/issueSupports";
import { withConnection } from "../db/pool";
import { findPublicMarks } from "../db/publicPhotos";
import type { User } from "../db/users";
import { distanceM } from "../domain/geo";
import type { PriorityConfig } from "../domain/priority";
import { findActiveIssuesNear } from "../issues/nearby";
import { issueSummary, staffView } from "../issues/views";
import { openJobViews } from "./assignmentViews";
import { findSuggestions } from "./priorities";

export async function queueView(issues: Issue[]) {
  const ids = issues.map((issue) => issue.id);
  const flags = await findOpenFlags(ids);
  const supports = await findSupportSignals(ids);
  return issues.map((issue) => ({
    ...issueSummary(issue),
    ...supports.get(issue.id),
    flags: flags.get(issue.id),
  }));
}

export async function priorityView(
  issues: Issue[],
  config: PriorityConfig,
  deadlines: DeadlineConfig,
) {
  const { suggestions, jobs } = await withConnection(async (connection) => ({
    suggestions: await findSuggestions(connection, issues, config),
    jobs: await openJobViews(connection, issues, deadlines),
  }));
  return issues.map((issue) => ({
    ...issueSummary(issue),
    priority: issue.priority,
    suggestion: suggestions.get(issue.id)!,
    job: jobs.get(issue.id) ?? null,
  }));
}

export async function reviewView(issue: Issue, officer: User, radiusM: number) {
  const base = await staffView(issue, officer);
  const supports = await findSupportSignals([issue.id]);
  const nearby = await findActiveIssuesNear(issue, radiusM);
  const marks = await withConnection((connection) =>
    findPublicMarks(connection, issue.id),
  );
  return {
    ...base,
    photo: base.photo && {
      ...base.photo,
      isPublic: marks.get(base.photo.id) ?? null,
    },
    ...supports.get(issue.id),
    ...(await findDuplicateLinks(issue.id)),
    deviceDistanceM: deviceDistance(issue, base.photo),
    infoRequests: await findInfoRequests(issue.id),
    possibleDuplicates: nearby
      .filter((other) => other.id !== issue.id)
      .map((other) => ({
        ...issueSummary(other),
        distanceM: Math.round(distanceM(issue, other)),
      })),
  };
}

function deviceDistance(
  issue: Issue,
  photo: { latitude: number | null; longitude: number | null } | undefined,
): number | null {
  if (!photo || photo.latitude === null || photo.longitude === null) {
    return null;
  }
  const { latitude, longitude } = photo;
  return Math.round(distanceM(issue, { latitude, longitude }));
}
