import type { Connection } from "oracledb";
import { insertAuditEntry } from "../db/auditLog";
import { findIssueDisputes, insertDispute, type Dispute } from "../db/disputes";
import { findApprovedRepair } from "../db/evidence";
import {
  findFeedbackAnswers,
  findFeedbackPerson,
  insertFeedbackAnswer,
  type FeedbackAnswer,
  type FeedbackPerson,
} from "../db/feedback";
import {
  findEntityByRequestId,
  insertRequestId,
  isRequestIdUsed,
} from "../db/idempotencyKeys";
import { insertPhoto } from "../db/issuePhotos";
import { lockIssue, type Issue } from "../db/issues";
import { insertNotification } from "../db/notifications";
import { withTransaction } from "../db/pool";
import { findActiveAdmins, lockUser, type User } from "../db/users";
import { NOT_FIXED_REASONS, opensDispute } from "../domain/disputes";
import { HttpError } from "../errors";
import type { FeedbackForm } from "./feedbackForm";
import { checkPhoto } from "./photo";
import { raiseDisputeFlag } from "./systemFlags";

export function canAnswer(
  issue: Issue,
  person: FeedbackPerson,
  now: Date,
): boolean {
  return (
    issue.status === "RESOLVED" &&
    issue.repairRound === person.repairRound &&
    issue.feedbackUntil !== null &&
    now < issue.feedbackUntil
  );
}

// Disputes that an Admin dismissed in this round.
export function dismissedIn(round: number, disputes: Dispute[]): number[] {
  return disputes
    .filter(
      ({ repairRound, decision }) =>
        repairRound === round && decision === "DISMISSED",
    )
    .map(({ id }) => id);
}

// Returns false if nothing was added.
export async function saveFeedback(
  citizen: User,
  issueId: number,
  form: FeedbackForm,
  content: Buffer | undefined,
  receivedAt: Date,
): Promise<boolean> {
  if (content && form.answer === "YES_FIXED") {
    throw new HttpError(400, "Send a photo only if it is not fixed.");
  }
  if (content && !form.captured_at) {
    throw new HttpError(400, "captured_at: Say when the photo was taken");
  }
  const photo = content && (await checkPhoto(content));

  return withTransaction(async (connection) => {
    await lockUser(connection, citizen.id);
    const issue = await lockIssue(connection, issueId);
    const person =
      issue && (await findFeedbackPerson(connection, issueId, citizen.id));
    // Who was not asked learns nothing, also not that the issue exists.
    if (!person) {
      throw new HttpError(404, "Not found");
    }
    const answers = await findFeedbackAnswers(
      connection,
      issueId,
      person.repairRound,
    );
    const own = answers.filter(({ feedbackId }) => feedbackId === person.id);
    const requestId = form.client_request_id;
    if (await isRequestIdUsed(connection, citizen.id, requestId)) {
      await checkRepeated(connection, citizen, requestId, own);
      return false;
    }
    if (!canAnswer(issue, person, receivedAt)) {
      throw new HttpError(409, "The time to answer is over.");
    }
    if (!photo && isSame(own.at(-1), form)) {
      return false;
    }

    const disputeId = await findOrOpenDispute(
      connection,
      issue,
      form,
      photo !== undefined,
      own,
    );
    const answerId = await insertFeedbackAnswer(connection, {
      feedbackId: person.id,
      answer: form.answer,
      reason: form.reason,
      disputeId,
    });
    const photoId =
      photo &&
      (await insertPhoto(connection, {
        ...photo,
        kind: "FEEDBACK",
        feedbackAnswerId: answerId,
        issueId,
        uploadedBy: citizen.id,
        capturedAt: form.captured_at,
        deviceTime: form.device_time,
        receivedAt,
        latitude: form.device_lat,
        longitude: form.device_lng,
        accuracyM: form.device_accuracy_m,
      }));
    await insertRequestId(
      connection,
      citizen.id,
      requestId,
      "FEEDBACK_ANSWER",
      answerId,
    );
    await insertAuditEntry(connection, {
      actor: citizen,
      action: "FEEDBACK_SENT",
      entityType: "FEEDBACK_ANSWER",
      entityId: answerId,
      issueId,
      oldValue: own.at(-1)?.answer,
      newValue: form.answer,
      reason: form.reason && NOT_FIXED_REASONS[form.reason],
      evidenceRefs: photoId ? `photo:${photoId}` : undefined,
    });
    return true;
  });
}

async function checkRepeated(
  connection: Connection,
  citizen: User,
  requestId: string,
  own: FeedbackAnswer[],
): Promise<void> {
  const answerId = await findEntityByRequestId(
    connection,
    citizen.id,
    requestId,
    "FEEDBACK_ANSWER",
  );
  if (!own.some(({ id }) => id === answerId)) {
    throw new HttpError(409, "This client_request_id was used before.");
  }
}

function isSame(last: FeedbackAnswer | undefined, form: FeedbackForm): boolean {
  return last?.answer === form.answer && last.reason === (form.reason ?? null);
}

// Any answer while a dispute is open belongs to it, so that the Admin sees it.
async function findOrOpenDispute(
  connection: Connection,
  issue: Issue,
  form: FeedbackForm,
  hasPhoto: boolean,
  own: FeedbackAnswer[],
): Promise<number | undefined> {
  const disputes = await findIssueDisputes(connection, issue.id);
  const open = disputes.find(({ decision }) => decision === null);
  if (open) {
    return open.id;
  }
  const dismissedIds = dismissedIn(issue.repairRound, disputes);
  if (!form.reason || !opensDispute(form.reason, hasPhoto, own, dismissedIds)) {
    return undefined;
  }
  const repair = (await findApprovedRepair(connection, issue.id))!;
  const disputeId = await insertDispute(connection, {
    issueId: issue.id,
    repairRound: issue.repairRound,
    submissionId: repair.submissionId,
  });
  const reason = NOT_FIXED_REASONS[form.reason];
  await raiseDisputeFlag(connection, issue.id, disputeId, reason);
  for (const userId of await findActiveAdmins(connection)) {
    await insertNotification(connection, {
      userId,
      issueId: issue.id,
      eventType: "DISPUTE_OPENED",
      message: reason,
    });
  }
  return disputeId;
}
