import type { Connection } from "oracledb";
import type { Config } from "../config";
import {
  countDecidedDisputes,
  findDecidedDisputes,
  findIssueDisputes,
  findOpenDisputes,
  type Dispute,
} from "../db/disputes";
import {
  findFeedbackAnswers,
  findFeedbackPeople,
  type FeedbackAnswer,
} from "../db/feedback";
import { findEvidencePhotos } from "../db/issuePhotos";
import { findIssuesByIds, type Issue } from "../db/issues";
import { withConnection } from "../db/pool";
import { findDisputeVisits } from "../db/siteInspections";
import type { User } from "../db/users";
import { readDisputeWaiting } from "../domain/disputes";
import { checkLocation } from "../domain/locationCheck";
import { issueSummary } from "../issues/views";
import {
  photoView,
  repairsView,
  visitView,
} from "../officer/verificationViews";
import { findLatest } from "./disputes";

export type DisputeSettings = Pick<
  Config,
  "priority" | "deadlines" | "verification" | "locationCheck"
>;

async function summaries(connection: Connection, disputes: Dispute[]) {
  const issues = await findIssuesByIds(
    connection,
    disputes.map(({ issueId }) => issueId),
  );
  const views = [];
  for (const dispute of disputes) {
    const { issueId, repairRound, openedAt, decision, decidedAt } = dispute;
    const people = await findFeedbackPeople(connection, issueId, repairRound);
    const answers = await findFeedbackAnswers(connection, issueId, repairRound);
    views.push({
      ...issueSummary(issues.get(issueId)!),
      openedAt,
      decision,
      decidedAt,
      ...(decision ? {} : readDisputeWaiting(openedAt, dispute.reinspections)),
      counts: countAnswers(
        people.map(({ id }) =>
          answers.filter(({ feedbackId }) => feedbackId === id).at(-1),
        ),
      ),
      hasLaterAnswer:
        decidedAt !== null &&
        answers.some(
          ({ answer, sentAt }) => answer === "NOT_FIXED" && sentAt > decidedAt,
        ),
    });
  }
  return views;
}

// Silence has its own number, so that nobody takes it for "fixed".
function countAnswers(latest: (FeedbackAnswer | undefined)[]) {
  const count = (wanted: FeedbackAnswer["answer"]) =>
    latest.filter((entry) => entry?.answer === wanted).length;
  return {
    fixed: count("YES_FIXED"),
    notFixed: count("NOT_FIXED"),
    noResponse: count("NO_RESPONSE"),
    notYet: latest.filter((entry) => !entry).length,
  };
}

// The longest wait comes first.
export function openDisputeList() {
  return withConnection(async (connection) => {
    const views = await summaries(
      connection,
      await findOpenDisputes(connection),
    );
    return views.sort(
      (a, b) => a.waitingSince!.getTime() - b.waitingSince!.getTime(),
    );
  });
}

export function decidedDisputeList(page: number, pageSize: number) {
  return withConnection(async (connection) => ({
    disputes: await summaries(
      connection,
      await findDecidedDisputes(connection, (page - 1) * pageSize, pageSize),
    ),
    total: await countDecidedDisputes(connection),
  }));
}

export async function findLastDispute(
  issueId: number,
): Promise<Dispute | undefined> {
  return withConnection(async (connection) =>
    (await findIssueDisputes(connection, issueId)).at(-1),
  );
}

// The repair as on the page of repairs, with what the citizens say about it.
export async function disputeView(
  issue: Issue,
  admin: User,
  settings: DisputeSettings,
) {
  const repairs = await repairsView(issue, admin, settings);
  const dispute = await withConnection(async (connection) => {
    const disputes = await findIssueDisputes(connection, issue.id);
    const last = disputes.at(-1)!;
    const { repairRound } = last;
    const people = await findFeedbackPeople(connection, issue.id, repairRound);
    const answers = await findFeedbackAnswers(
      connection,
      issue.id,
      repairRound,
    );
    const visits = await findDisputeVisits(connection, issue.id);
    const photos = await findEvidencePhotos(connection, issue.id);
    const toPhoto = photoView(issue, "/admin/repairs");
    return {
      id: last.id,
      openedAt: last.openedAt,
      submissionId: last.submissionId,
      isOwnApproval: last.approvedBy === admin.id,
      answerUntil: issue.feedbackUntil,
      latest: await findLatest(connection, last),
      waiting: last.decision
        ? null
        : readDisputeWaiting(last.openedAt, last.reinspections),
      people: people.map(({ id, userId, fullName }) => ({
        fullName,
        isReporter: userId === issue.reporterId,
        answers: answers
          .filter(({ feedbackId }) => feedbackId === id)
          .map(({ id: answerId, answer, reason, sentAt, photo }) => ({
            id: answerId,
            answer,
            reason,
            sentAt,
            photo: photo && {
              ...toPhoto(photo),
              ...placeOf(issue, photo, settings),
            },
          })),
      })),
      decisions: disputes.map((entry) => ({
        id: entry.id,
        openedAt: entry.openedAt,
        decision: entry.decision,
        reason: entry.decisionReason,
        decidedAt: entry.decidedAt,
        decidedBy: entry.decidedByName,
        reinspections: entry.reinspections.map((reinspection) => ({
          id: reinspection.id,
          reason: reinspection.reason,
          askedAt: reinspection.askedAt,
          cancelledAt: reinspection.cancelledAt,
          visits: visits
            .filter(({ reinspectionId }) => reinspectionId === reinspection.id)
            .map((visit) => ({
              ...visitView(visit, undefined),
              flags: [],
              photos: photos
                .filter((photo) => photo.inspectionId === visit.id)
                .map(toPhoto),
            })),
        })),
      })),
    };
  });
  return { ...repairs!, dispute };
}

// A missing location says nothing about the citizen.
function placeOf(
  issue: Issue,
  photo: NonNullable<FeedbackAnswer["photo"]>,
  { locationCheck }: DisputeSettings,
) {
  const { latitude, longitude, accuracyM } = photo;
  const device =
    latitude === null || longitude === null ? null : { latitude, longitude };
  return {
    isFarAway:
      checkLocation(issue, device, accuracyM, locationCheck).length > 0,
  };
}
