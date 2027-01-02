import type { Connection } from "oracledb";
import {
  AiUnavailable,
  type AiClient,
  type PhotoVerdict,
} from "../ai/AiClient";
import type { ReportConfig } from "../config";
import {
  findLastAiAnswer,
  hasVerdict,
  insertFingerprint,
  insertRisk,
  insertTextScores,
  insertVerdict,
} from "../db/aiResults";
import { findSubmission } from "../db/evidence";
import { findOpenReportFlag, hasJobFlag } from "../db/issueFlags";
import { findPhotoKind, readPhotoForAi } from "../db/issuePhotos";
import { findIssue, lockIssue, type Issue } from "../db/issues";
import {
  findLastNotificationOf,
  insertNotification,
} from "../db/notifications";
import { withConnection } from "../db/pool";
import { findActiveAdmins, lockUser } from "../db/users";
import { canCompareText } from "../domain/duplicates";
import { checkedText } from "../domain/recordings";
import { isActive } from "../domain/issueStatus";
import { findActiveIssuesNear } from "../issues/nearby";
import { createAiCopy } from "../issues/publicCopy";
import {
  clearReportFlags,
  raiseAiFlag,
  raiseJobFlag,
} from "../issues/systemFlags";
import type { JobHandlers, SlowJob } from "./runJobs";

const MAX_TEXTS = 50;

const LOOKS_LIKE: Record<PhotoVerdict["reason"], string> = {
  PERSON: "a person",
  SCREEN: "a screen or a screenshot",
  INDOOR: "a room",
  DOCUMENT: "a document",
  OBJECT: "something other than a road",
  POTHOLE: "a pothole",
  UNSURE: "a road",
};

export function aiChecks(
  client: AiClient,
  config: Pick<ReportConfig, "duplicateRadiusM" | "duplicates">,
): JobHandlers {
  const handlers: Record<string, SlowJob["ask"]> = {
    AI_CHECK: (photoId) => checkReportPhoto(client, photoId),
    COMPARE_TEXTS: (issueId) => compareTexts(client, issueId, config),
    DAMAGE_CHECK: (photoId) => checkRepairPhoto(client, photoId),
  };
  return Object.fromEntries(
    Object.entries(handlers).map(([type, ask]) => [
      type,
      { ask, onFailed: tellAdmins },
    ]),
  );
}

const nothing = (outcome: string) => async () => outcome;

const checkReportPhoto = async (client: AiClient, photoId: number) => {
  const photo = await readPhotoForAi(photoId);
  if (!photo) {
    throw new Error("The photo does not exist");
  }
  const isAdded = photo.kind === "INFO_ANSWER";
  if ((photo.kind !== "REPORT" && !isAdded) || (await hasResult(photoId))) {
    return nothing("not needed");
  }
  const copy = await createAiCopy(photo.content);
  const verdict = await client.validatePhoto(copy);
  const risk =
    verdict.verdict === "VALID" ? await client.rateRisk(copy) : undefined;
  const fingerprint = await client.fingerprint(copy);

  return async (connection: Connection) => {
    // Locked, so that a decision or a new photo comes either before or after.
    const issue = (await lockIssue(connection, photo.issueId))!;
    if (await hasVerdict(connection, photoId)) {
      return "already checked";
    }
    await insertVerdict(connection, photoId, verdict);
    if (risk) {
      await insertRisk(connection, photoId, risk);
    }
    await insertFingerprint(connection, photoId, fingerprint);
    if (isAdded) {
      return flagAddedPhoto(connection, issue, verdict);
    }
    if ((await findPhotoKind(connection, photoId)) !== "REPORT") {
      return "stored, but the photo was replaced";
    }
    await clearReportFlags(
      connection,
      issue.id,
      ["VALIDATION_PENDING"],
      "The photo was checked",
    );
    if (verdict.verdict === "VALID" || !isActive(issue)) {
      return `${verdict.verdict}, no new flags`;
    }
    if (verdict.verdict === "UNCERTAIN") {
      await raiseAiFlag(
        connection,
        issue.id,
        "AI_UNCERTAIN",
        "The AI check is not sure what the photo shows",
      );
      return "UNCERTAIN, raised AI_UNCERTAIN";
    }
    const reason = `The photo looks like ${LOOKS_LIKE[verdict.reason]}`;
    await raiseAiFlag(
      connection,
      issue.id,
      "AI_INVALID",
      `${reason} (${percent(verdict.confidence)})`,
    );
    // After the review there is nothing left for the citizen to choose.
    if (issue.status === "REPORTED") {
      await insertNotification(connection, {
        userId: issue.reporterId,
        issueId: issue.id,
        eventType: "PHOTO_DOUBTED",
        message: reason,
      });
    }
    return "INVALID, raised AI_INVALID";
  };
};

// The citizen is not asked about a photo that was added later.
async function flagAddedPhoto(
  connection: Connection,
  issue: Issue,
  { verdict, reason }: PhotoVerdict,
): Promise<string> {
  const type = verdict === "INVALID" ? "AI_INVALID" : "AI_UNCERTAIN";
  if (
    verdict === "VALID" ||
    !isActive(issue) ||
    (await findOpenReportFlag(connection, issue.id, type)) !== undefined
  ) {
    return `${verdict}, no new flags`;
  }
  await raiseAiFlag(
    connection,
    issue.id,
    type,
    verdict === "INVALID"
      ? `The photo that was added looks like ${LOOKS_LIKE[reason]}`
      : "The AI check is not sure what the photo that was added shows",
  );
  return `${verdict}, raised ${type}`;
}

// An answer about a repair only ever raises a flag. Anything else is stored and
// not shown, because the model misses potholes.
const checkRepairPhoto = async (client: AiClient, photoId: number) => {
  const photo = await readPhotoForAi(photoId);
  if (!photo?.submissionId) {
    throw new Error("The repair photo does not exist");
  }
  const { issueId, submissionId, inspectionId } = photo;
  if (await hasResult(photoId)) {
    return nothing("not needed");
  }
  const verdict = await client.validatePhoto(await createAiCopy(photo.content));

  return async (connection: Connection) => {
    await lockIssue(connection, issueId);
    if (await hasVerdict(connection, photoId)) {
      return "already checked";
    }
    await insertVerdict(connection, photoId, verdict);
    const submission = (await findSubmission(connection, submissionId))!;
    const subject = {
      assignmentId: submission.assignmentId,
      submissionId,
      inspectionId: inspectionId ?? undefined,
    };
    if (
      verdict.verdict !== "VALID" ||
      submission.state !== "SUBMITTED" ||
      (await hasJobFlag(connection, "DAMAGE_VISIBLE", subject))
    ) {
      return "no new flags";
    }
    await raiseJobFlag(
      connection,
      issueId,
      "DAMAGE_VISIBLE",
      `A pothole may still be visible in a photo of the ${inspectionId ? "site visit" : "repair"} (${percent(verdict.confidence)})`,
      subject,
    );
    return "raised DAMAGE_VISIBLE";
  };
};

const compareTexts = async (
  client: AiClient,
  issueId: number,
  {
    duplicateRadiusM,
    duplicates,
  }: Pick<ReportConfig, "duplicateRadiusM" | "duplicates">,
) => {
  const issue = await findIssue(issueId);
  if (!issue) {
    throw new Error("The issue does not exist");
  }
  const text = checkedText(issue);
  if (!isActive(issue) || !text || !canCompareText(text, duplicates)) {
    return nothing("not needed");
  }
  const others = (await findActiveIssuesNear(issue, duplicateRadiusM))
    .map((other) => ({ id: other.id, text: checkedText(other) }))
    .filter(
      (other): other is { id: number; text: string } =>
        other.id !== issueId &&
        other.text !== null &&
        canCompareText(other.text, duplicates),
    )
    .slice(0, MAX_TEXTS);
  if (others.length === 0) {
    return nothing("nothing to compare with");
  }
  const result = await client.compareTexts(
    text,
    others.map((other) => other.text),
  );
  return async (connection: Connection) => {
    // An Officer may have corrected the text in the meantime.
    if (checkedText((await lockIssue(connection, issueId))!) !== text) {
      return "the text has changed";
    }
    await insertTextScores(connection, issue, others, result);
    return `compared with ${others.length}`;
  };
};

function hasResult(photoId: number): Promise<boolean> {
  return withConnection((connection) => hasVerdict(connection, photoId));
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}

// Once for each outage: not again until the service has answered.
export async function tellAdmins(
  connection: Connection,
  error: unknown,
): Promise<void> {
  if (!(error instanceof AiUnavailable)) {
    return;
  }
  for (const userId of await findActiveAdmins(connection)) {
    // Another worker may be telling the same Admin.
    await lockUser(connection, userId);
    const told = await findLastNotificationOf(
      connection,
      userId,
      "AI_UNAVAILABLE",
    );
    const answered = await findLastAiAnswer(connection);
    if (!told || (answered && answered > told)) {
      await insertNotification(connection, {
        userId,
        eventType: "AI_UNAVAILABLE",
      });
    }
  }
}
