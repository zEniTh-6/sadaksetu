import type { Connection } from "oracledb";
import { findIssueDisputes, type Dispute } from "../db/disputes";
import { findApprovedRepairOf } from "../db/evidence";
import {
  findFeedbackAnswers,
  findFeedbackPerson,
  type FeedbackAnswer,
} from "../db/feedback";
import { readReportPhoto } from "../db/issuePhotos";
import { findIssue } from "../db/issues";
import { withConnection } from "../db/pool";
import {
  findPublicPhotoOf,
  readPublicCopy,
  type ComparedPhoto,
} from "../db/publicPhotos";
import type { User } from "../db/users";
import { readDisputeChance } from "../domain/disputes";
import { canAnswer, dismissedIn } from "./feedback";
import { issueReference } from "./views";

async function findAsked(
  connection: Connection,
  issueId: number,
  citizen: User,
) {
  const issue = await findIssue(issueId);
  const person =
    issue && (await findFeedbackPerson(connection, issueId, citizen.id));
  if (!person) {
    return undefined;
  }
  const repair = (await findApprovedRepairOf(
    connection,
    issueId,
    person.repairRound,
  ))!;
  return { issue, person, repair };
}

// For one person who was asked. A supporter reads it too, so nothing that the
// reporter or another citizen wrote belongs here. Undefined for anyone else.
export function feedbackView(issueId: number, citizen: User) {
  return withConnection(async (connection) => {
    const asked = await findAsked(connection, issueId, citizen);
    if (!asked) {
      return undefined;
    }
    const { issue, person, repair } = asked;
    const round = person.repairRound;
    const own = (await findFeedbackAnswers(connection, issueId, round)).filter(
      ({ feedbackId }) => feedbackId === person.id,
    );
    const disputes = (await findIssueDisputes(connection, issueId)).filter(
      ({ repairRound }) => repairRound === round,
    );
    const last = own.at(-1);
    const photoUrl = async (which: ComparedPhoto) =>
      (await findComparedPhoto(connection, asked, citizen, which))
        ? `/issues/${issueId}/feedback/photos/${which}`
        : null;
    return {
      issueId,
      reference: issueReference(issueId),
      reportedAt: issue.createdAt,
      verifiedAt: repair.approvedAt,
      answerUntil: issue.repairRound === round ? issue.feedbackUntil : null,
      canAnswer: canAnswer(issue, person, new Date()),
      photos: {
        before: await photoUrl("before"),
        after: await photoUrl("after"),
      },
      answer: last
        ? {
            answer: last.answer,
            reason: last.reason,
            sentAt: last.sentAt,
            hasPhoto: last.photo !== null,
          }
        : null,
      hasOpenDispute: disputes.some(
        (dispute) => !dispute.decision && hasDisputed(dispute, own),
      ),
      nextDispute: readDisputeChance(own, dismissedIn(round, disputes)),
      replies: disputes.flatMap((dispute) => repliesOf(dispute, own)),
    };
  });
}

function hasDisputed({ id }: Dispute, own: FeedbackAnswer[]): boolean {
  return own.some(
    ({ answer, disputeId }) => answer === "NOT_FIXED" && disputeId === id,
  );
}

// What an Admin wrote to this person. Everyone who was asked reads why the issue
// was reopened.
function repliesOf(dispute: Dispute, own: FeedbackAnswer[]) {
  const isOwn = hasDisputed(dispute, own);
  const replies = isOwn
    ? dispute.reinspections.map(({ reason, askedAt }) => ({
        type: "REINSPECTION" as const,
        reason,
        sentAt: askedAt,
      }))
    : [];
  const { decision, decisionReason, decidedAt } = dispute;
  if (!decision || (decision === "DISMISSED" && !isOwn)) {
    return replies;
  }
  return [
    ...replies,
    {
      type:
        decision === "DISMISSED"
          ? ("DISMISSED" as const)
          : ("REOPENED" as const),
      reason: decisionReason!,
      sentAt: decidedAt!,
    },
  ];
}

// The reporter took the first photo. All others need to be safe to publish.
async function findComparedPhoto(
  connection: Connection,
  { issue, repair }: NonNullable<Awaited<ReturnType<typeof findAsked>>>,
  citizen: User,
  which: ComparedPhoto,
): Promise<number | "REPORT" | undefined> {
  return which === "before" && issue.reporterId === citizen.id
    ? "REPORT"
    : findPublicPhotoOf(connection, issue.id, repair.submissionId, which);
}

export async function readComparedPhoto(
  issueId: number,
  citizen: User,
  which: ComparedPhoto,
) {
  const found = await withConnection(async (connection) => {
    const asked = await findAsked(connection, issueId, citizen);
    return asked && findComparedPhoto(connection, asked, citizen, which);
  });
  if (found === undefined) {
    return undefined;
  }
  if (found === "REPORT") {
    return readReportPhoto(issueId);
  }
  const content = await readPublicCopy(found);
  return content && { content, mimeType: "image/jpeg" };
}
