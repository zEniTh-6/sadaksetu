import type { DeadlineConfig, ReportConfig } from "../config";
import { findFingerprints, findTextScores } from "../db/aiResults";
import { findAddedDetails } from "../db/addedDetails";
import { findInfoRequests, type InfoRequest } from "../db/infoRequests";
import { findOpenFlags } from "../db/issueFlags";
import { findDuplicateLinks } from "../db/issueLinks";
import type { Issue } from "../db/issues";
import { findSupportSignals } from "../db/issueSupports";
import { withConnection } from "../db/pool";
import { findPublicMarks } from "../db/publicPhotos";
import { findChecksOfIssues } from "../db/siteChecks";
import type { User } from "../db/users";
import {
  canCompareText,
  photoDifference,
  rankDuplicates,
} from "../domain/duplicates";
import { distanceM } from "../domain/geo";
import type { PriorityConfig } from "../domain/priority";
import { checkedText } from "../domain/recordings";
import { detailsUntil, readReviewState } from "../domain/siteCheck";
import { findActiveIssuesNear } from "../issues/nearby";
import { issueSummary, staffView } from "../issues/views";
import { openJobViews } from "./assignmentViews";
import { photoUrls } from "./hiddenRepairs";
import { findSuggestions } from "./priorities";
import { siteChecksOf } from "./siteCheckViews";

export async function queueView(
  issues: Issue[],
  { detailWindowDays }: ReportConfig,
) {
  const ids = issues.map((issue) => issue.id);
  const questions = await findInfoRequests(ids);
  const checks = await withConnection((connection) =>
    findChecksOfIssues(connection, ids),
  );
  const now = new Date();
  const stateOf = (id: number) =>
    readReviewState(
      checks.filter(({ issueId }) => issueId === id),
      questions.filter(({ issueId }) => issueId === id),
      detailWindowDays,
      now,
    );
  const flags = await findOpenFlags(ids);
  const supports = await findSupportSignals(ids);
  return issues.map((issue) => ({
    ...issueSummary(issue),
    ...supports.get(issue.id),
    flags: flags.get(issue.id),
    reviewState: stateOf(issue.id),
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

export async function reviewView(
  issue: Issue,
  officer: User,
  config: ReportConfig,
) {
  const base = await staffView(issue, officer, config.recurrence);
  const supports = await findSupportSignals([issue.id]);
  const { suggested, others } = await nearbyIssues(issue, config);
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
    infoRequests: (await findInfoRequests([issue.id])).map((request) =>
      questionView(issue.id, request, config),
    ),
    rejectionDetails: (
      await withConnection((connection) =>
        findAddedDetails(connection, issue.id),
      )
    )
      .filter(({ infoRequestId }) => infoRequestId === null)
      .map(({ id, details, sentAt, decision, decisionReason, photoId }) => ({
        id,
        details,
        sentAt,
        decision,
        decisionReason,
        photo: photoId === null ? null : photoUrls(issue.id, photoId),
      })),
    siteChecks: await withConnection((connection) =>
      siteChecksOf(connection, issue),
    ),
    possibleDuplicates: suggested,
    otherNearby: others,
  };
}

function questionView(
  issueId: number,
  { id, question, askedAt, answer, answeredAt, photoId }: InfoRequest,
  { detailWindowDays }: ReportConfig,
) {
  const answerUntil = detailsUntil(askedAt, detailWindowDays);
  return {
    id,
    question,
    createdAt: askedAt,
    answer,
    answeredAt,
    answerUntil,
    isUnanswered: !answeredAt && answerUntil <= new Date(),
    photo: photoId === null ? null : photoUrls(issueId, photoId),
  };
}

async function nearbyIssues(
  issue: Issue,
  { duplicateRadiusM, duplicates }: ReportConfig,
) {
  const nearby = (await findActiveIssuesNear(issue, duplicateRadiusM)).filter(
    ({ id }) => id !== issue.id,
  );
  const hashes = await findFingerprints([
    issue.id,
    ...nearby.map(({ id }) => id),
  ]);
  const scores = await findTextScores(issue.id);
  // Without a checked text on both sides, only the distance and the photo count.
  const canCompare = (one: Issue) => {
    const text = checkedText(one);
    return text !== null && canCompareText(text, duplicates);
  };
  return rankDuplicates(
    nearby.map((other) => ({
      ...issueSummary(other),
      distanceM: Math.round(distanceM(issue, other)),
      textSimilarity:
        canCompare(issue) && canCompare(other)
          ? (scores.get(other.id) ?? null)
          : null,
      photoDifference: photoDifference(
        hashes.get(issue.id),
        hashes.get(other.id),
      ),
    })),
    duplicates,
  );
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
