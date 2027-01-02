import { z } from "zod";
import type { ReportConfig } from "../config";
import {
  findAddedDetails,
  insertAddedDetail,
  type AddedDetail,
} from "../db/addedDetails";
import { insertAuditEntry } from "../db/auditLog";
import {
  findEntityByRequestId,
  insertRequestId,
  isRequestIdUsed,
} from "../db/idempotencyKeys";
import { findInfoRequests, type InfoRequest } from "../db/infoRequests";
import { insertPhoto } from "../db/issuePhotos";
import { lockIssue, type Issue } from "../db/issues";
import { insertNotification } from "../db/notifications";
import { withConnection, withTransaction } from "../db/pool";
import { findActiveAdmins, lockUser, type User } from "../db/users";
import { detailsUntil } from "../domain/siteCheck";
import { HttpError } from "../errors";
import { idField } from "../validation";
import { checkPhoto } from "./photo";
import {
  hasWholeLocation,
  optional,
  phoneFields,
  required,
  time,
  WHOLE_LOCATION,
} from "./reportForm";
import { flagPhotoTime, queuePhotoChecks } from "./reports";

export const detailForm = z
  .strictObject({
    details: required(
      z
        .string("Write what you want to add")
        .trim()
        .max(1000, "Use at most 1000 characters"),
    ),
    // The question that this answers. Left out after a rejection.
    info_request_id: optional(idField),
    captured_at: optional(time),
    ...phoneFields,
  })
  .refine(hasWholeLocation, WHOLE_LOCATION);

type DetailForm = z.infer<typeof detailForm>;

// Details for the rejection that is in force now, not for an earlier one.
function findRejectionDetail(
  { closure }: Issue,
  details: AddedDetail[],
): AddedDetail | undefined {
  return details.find(
    ({ infoRequestId, sentAt }) =>
      infoRequestId === null && closure && sentAt > closure.closedAt,
  );
}

// What the reporter was asked, and whether they can add something. Nothing here
// says who asked or what an Officer saw.
export async function addedDetailsView(
  issue: Issue,
  { detailWindowDays }: ReportConfig,
  now = new Date(),
) {
  const questions = await findInfoRequests([issue.id]);
  const isInReview = issue.status === "REPORTED" && !issue.closure;
  const view = {
    questions: questions.map(
      ({ id, question, askedAt, answer, answeredAt }) => {
        const answerUntil = detailsUntil(askedAt, detailWindowDays);
        return {
          id,
          question,
          askedAt,
          answer,
          answeredAt,
          answerUntil,
          canAnswer: isInReview && !answeredAt && now < answerUntil,
        };
      },
    ),
  };
  if (issue.closure?.type !== "REJECTED") {
    return { ...view, rejection: null };
  }
  const detail = findRejectionDetail(
    issue,
    await withConnection((connection) =>
      findAddedDetails(connection, issue.id),
    ),
  );
  const addUntil = detailsUntil(issue.closure.closedAt, detailWindowDays);
  return {
    ...view,
    rejection: {
      addUntil,
      canAdd: !detail && now < addUntil,
      detail: detail
        ? {
            details: detail.details,
            sentAt: detail.sentAt,
            decisionReason: detail.decisionReason,
          }
        : null,
    },
  };
}

// Returns false if this was sent before.
export async function addDetails(
  citizen: User,
  issueId: number,
  form: DetailForm,
  content: Buffer | undefined,
  receivedAt: Date,
  config: ReportConfig,
): Promise<boolean> {
  if (content && !form.captured_at) {
    throw new HttpError(400, "captured_at: Say when the photo was taken");
  }
  const photo = content && (await checkPhoto(content));
  return withTransaction(async (connection) => {
    await lockUser(connection, citizen.id);
    const issue = await lockIssue(connection, issueId);
    if (!issue || issue.reporterId !== citizen.id) {
      throw new HttpError(404, "Not found");
    }
    const earlier = await findAddedDetails(connection, issueId);
    const requestId = form.client_request_id;
    if (await isRequestIdUsed(connection, citizen.id, requestId)) {
      const savedId = await findEntityByRequestId(
        connection,
        citizen.id,
        requestId,
        "ADDED_DETAIL",
      );
      if (!earlier.some(({ id }) => id === savedId)) {
        throw new HttpError(409, "This client_request_id was used before.");
      }
      return false;
    }

    const question = await checkChance(
      issue,
      form.info_request_id,
      earlier,
      receivedAt,
      config,
    );
    const detailId = await insertAddedDetail(connection, {
      issueId,
      infoRequestId: question?.id,
      userId: citizen.id,
      details: form.details,
    });
    const photoId =
      photo &&
      (await insertPhoto(connection, {
        ...photo,
        kind: "INFO_ANSWER",
        addedDetailId: detailId,
        issueId,
        uploadedBy: citizen.id,
        capturedAt: form.captured_at,
        deviceTime: form.device_time,
        receivedAt,
        latitude: form.device_lat,
        longitude: form.device_lng,
        accuracyM: form.device_accuracy_m,
      }));
    if (photoId) {
      await queuePhotoChecks(connection, photoId, config);
      await flagPhotoTime(connection, issueId, form, receivedAt, config);
    }
    await insertRequestId(
      connection,
      citizen.id,
      requestId,
      "ADDED_DETAIL",
      detailId,
    );
    await insertAuditEntry(connection, {
      actor: citizen,
      action: "DETAIL_ADDED",
      entityType: "ADDED_DETAIL",
      entityId: detailId,
      issueId,
      evidenceRefs: [
        question && `info_request:${question.id}`,
        photoId && `photo:${photoId}`,
      ]
        .filter(Boolean)
        .join(","),
    });
    const readers = question
      ? [question.requestedBy]
      : await findActiveAdmins(connection);
    for (const userId of readers) {
      await insertNotification(connection, {
        userId,
        issueId,
        eventType: "DETAIL_ADDED",
      });
    }
    return true;
  });
}

// Returns the question, or undefined for details after a rejection. Each of the
// two has its own chance.
async function checkChance(
  issue: Issue,
  infoRequestId: number | undefined,
  earlier: AddedDetail[],
  now: Date,
  { detailWindowDays }: ReportConfig,
): Promise<InfoRequest | undefined> {
  if (infoRequestId !== undefined) {
    const question = (await findInfoRequests([issue.id])).find(
      ({ id }) => id === infoRequestId,
    );
    if (!question) {
      throw new HttpError(404, "Not found");
    }
    if (issue.closure || issue.status !== "REPORTED") {
      throw new HttpError(
        409,
        "SMKC has decided about this report in the meantime.",
        "ISSUE_CHANGED",
      );
    }
    if (earlier.some((detail) => detail.infoRequestId === infoRequestId)) {
      throw new HttpError(409, "You have already answered this question.");
    }
    refuseLate(question.askedAt, detailWindowDays, now);
    return question;
  }
  if (issue.closure?.type !== "REJECTED") {
    throw new HttpError(409, "You cannot add details to this report now.");
  }
  if (findRejectionDetail(issue, earlier)) {
    throw new HttpError(409, "You have already added details to this report.");
  }
  refuseLate(issue.closure.closedAt, detailWindowDays, now);
  return undefined;
}

function refuseLate(since: Date, windowDays: number, now: Date): void {
  if (now >= detailsUntil(since, windowDays)) {
    throw new HttpError(409, "The time to add details is over.");
  }
}
