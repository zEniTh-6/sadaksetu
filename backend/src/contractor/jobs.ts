import type { Connection } from "oracledb";
import {
  findOpenAssignment,
  insertDeadlineEvent,
  startAssignment,
  type Assignment,
} from "../db/assignments";
import { insertAuditEntry } from "../db/auditLog";
import {
  findEvidence,
  insertProgressUpdate,
  insertSubmission,
} from "../db/evidence";
import {
  findEntityByRequestId,
  insertRequestId,
  isRequestIdUsed,
} from "../db/idempotencyKeys";
import { clearFlagBySystem, findOpenMissedProgress } from "../db/issueFlags";
import { insertPhoto } from "../db/issuePhotos";
import { lockIssue, type Issue } from "../db/issues";
import { insertJob } from "../db/jobs";
import { insertNotification } from "../db/notifications";
import { withTransaction } from "../db/pool";
import { findActiveAdmins, lockUser, type User } from "../db/users";
import { currentPause, isStartedLate } from "../domain/deadlineClock";
import { changeStatus } from "../domain/issueStatus";
import {
  checkLocation,
  type LocationCheckConfig,
} from "../domain/locationCheck";
import { dayInCity, type Day } from "../domain/workingDays";
import { HttpError } from "../errors";
import { checkPhoto, type CheckedPhoto } from "../issues/photo";
import { raiseJobFlag, startedLateReason } from "../issues/systemFlags";
import { currentDeadline } from "../officer/assignments";
import type { ProgressForm, SubmissionForm } from "./forms";

interface OwnJob {
  issue: Issue;
  job: Assignment;
}

interface Upload {
  content: Buffer | undefined;
  capturedAt: Date;
}

// Someone else's job looks the same as one that does not exist.
async function lockOwnJob(
  connection: Connection,
  contractor: User,
  issueId: number,
): Promise<OwnJob> {
  const issue = await lockIssue(connection, issueId);
  const job = issue && (await findOpenAssignment(connection, issueId));
  if (!job || job.contractor.id !== contractor.contractorId) {
    throw new HttpError(404, "Not found");
  }
  return { issue, job };
}

export async function startWork(
  contractor: User,
  issueId: number,
): Promise<void> {
  await withTransaction(async (connection) => {
    const { issue, job } = await lockOwnJob(connection, contractor, issueId);
    if (job.startedAt) {
      return;
    }
    if (issue.status === "IN_PROGRESS") {
      // The contractor before this one had already started. The status stays,
      // and the citizen already knows.
      await startAssignment(connection, job.id);
      await insertAuditEntry(connection, {
        actor: contractor,
        action: "WORK_STARTED",
        entityType: "ASSIGNMENT",
        entityId: job.id,
        issueId,
        newValue: job.contractor.companyName,
      });
    } else {
      await changeStatus(connection, contractor, issueId, "IN_PROGRESS");
      await notifyStart(connection, issue.reporterId, issueId);
    }
    const isLate = isStartedLate(new Date(), job.events);
    const message = isLate
      ? `${startedLateReason(currentDeadline(job))}.`
      : undefined;
    const admins = isLate ? await findActiveAdmins(connection) : [];
    for (const userId of [job.officerId, ...admins]) {
      await notifyStart(connection, userId, issueId, message);
    }
  });
}

function notifyStart(
  connection: Connection,
  userId: number,
  issueId: number,
  message?: string,
) {
  return insertNotification(connection, {
    userId,
    issueId,
    eventType: "WORK_STARTED",
    message,
  });
}

// Returns false if this request was saved before.
export async function addProgress(
  contractor: User,
  issueId: number,
  form: ProgressForm,
  content: Buffer | undefined,
  receivedAt: Date,
  locationCheck: LocationCheckConfig,
): Promise<boolean> {
  const photos = await checkUploads([
    { content, capturedAt: form.captured_at },
  ]);
  return withTransaction(async (connection) => {
    const own = await lockForEvidence(
      connection,
      contractor,
      issueId,
      form.client_request_id,
      "PROGRESS_UPDATE",
    );
    if (!own) {
      return false;
    }
    refuseWithoutWork(own, "A progress photo is not needed");
    const { job } = own;
    const workDate = dayInCity(receivedAt);
    const progressUpdateId = await insertProgressUpdate(connection, {
      assignmentId: job.id,
      workDate,
      note: form.note,
      isLocationMissing: form.device_lat === undefined,
      userId: contractor.id,
    });
    const link = { kind: "PROGRESS" as const, progressUpdateId };
    await saveEvidence(
      { connection, contractor, own, form, receivedAt, locationCheck },
      { action: "PROGRESS_ADDED", entityType: "PROGRESS_UPDATE" },
      progressUpdateId,
      photos,
      link,
    );
    await closeMissedProgress(connection, own, workDate);
    return true;
  });
}

// Returns false if this request was saved before.
export async function submitRepair(
  contractor: User,
  issueId: number,
  form: SubmissionForm,
  contents: Buffer[],
  receivedAt: Date,
  locationCheck: LocationCheckConfig,
  aiJobAttempts: number,
): Promise<boolean> {
  if (contents.length === 0) {
    throw new HttpError(
      400,
      "Add at least one photo of the repair.",
      "PHOTO_INVALID",
    );
  }
  if (contents.length !== form.captured_at.length) {
    throw new HttpError(400, "Send captured_at once for each photo.");
  }
  const photos = await checkUploads(
    contents.map((content, index) => ({
      content,
      capturedAt: form.captured_at[index],
    })),
  );
  return withTransaction(async (connection) => {
    const own = await lockForEvidence(
      connection,
      contractor,
      issueId,
      form.client_request_id,
      "REPAIR_SUBMISSION",
    );
    if (!own) {
      return false;
    }
    refuseWithoutWork(own, "This repair is already submitted");
    const { issue, job } = own;
    const workDate = dayInCity(receivedAt);
    const submissionId = await insertSubmission(connection, {
      issueId,
      assignmentId: job.id,
      repairRound: issue.repairRound,
      workDate,
      note: form.note,
      isLocationMissing: form.device_lat === undefined,
      userId: contractor.id,
    });
    const link = { kind: "REPAIR" as const, submissionId };
    const photoIds = await saveEvidence(
      { connection, contractor, own, form, receivedAt, locationCheck },
      { action: "REPAIR_SUBMITTED", entityType: "REPAIR_SUBMISSION" },
      submissionId,
      photos,
      link,
    );
    for (const photoId of photoIds) {
      await insertJob(connection, "DAMAGE_CHECK", photoId, aiJobAttempts);
    }
    await pauseForSubmission(connection, contractor, job);
    // Without the note, because an Officer visits the place before reading it.
    await insertNotification(connection, {
      userId: job.officerId,
      issueId,
      eventType: "REPAIR_SUBMITTED",
    });
    await closeMissedProgress(connection, own, workDate);
    return true;
  });
}

function checkUploads(uploads: Upload[]) {
  return Promise.all(
    uploads.map(async ({ content, capturedAt }) => ({
      ...(await checkPhoto(content)),
      capturedAt,
    })),
  );
}

// Returns null if this request was saved before. Two copies of the same request
// wait for each other here.
async function lockForEvidence(
  connection: Connection,
  contractor: User,
  issueId: number,
  requestId: string,
  entityType: "PROGRESS_UPDATE" | "REPAIR_SUBMISSION",
): Promise<OwnJob | null> {
  await lockUser(connection, contractor.id);
  const own = await lockOwnJob(connection, contractor, issueId);
  if (!(await isRequestIdUsed(connection, contractor.id, requestId))) {
    return own;
  }
  const savedId = await findEntityByRequestId(
    connection,
    contractor.id,
    requestId,
    entityType,
  );
  const sent = await findEvidence(connection, issueId, own.job.id);
  const entries =
    entityType === "PROGRESS_UPDATE" ? sent.progressUpdates : sent.submissions;
  if (!entries.some(({ id }) => id === savedId)) {
    throw new HttpError(409, "This client_request_id was used before.");
  }
  return null;
}

function refuseWithoutWork({ issue, job }: OwnJob, whileWaiting: string): void {
  if (!job.startedAt || issue.status !== "IN_PROGRESS") {
    throw new HttpError(409, "Start the work first.");
  }
  if (currentPause(job.events)?.causes.includes("SUBMISSION")) {
    throw new HttpError(409, `${whileWaiting}. SMKC is checking it.`);
  }
}

interface EvidenceContext {
  connection: Connection;
  contractor: User;
  own: OwnJob;
  form: ProgressForm | SubmissionForm;
  receivedAt: Date;
  locationCheck: LocationCheckConfig;
}

async function saveEvidence(
  context: EvidenceContext,
  record:
    | { action: "PROGRESS_ADDED"; entityType: "PROGRESS_UPDATE" }
    | { action: "REPAIR_SUBMITTED"; entityType: "REPAIR_SUBMISSION" },
  entityId: number,
  photos: (CheckedPhoto & { capturedAt: Date })[],
  link:
    | { kind: "PROGRESS"; progressUpdateId: number }
    | { kind: "REPAIR"; submissionId: number },
): Promise<number[]> {
  const { connection, contractor, own, form, receivedAt } = context;
  const photoIds: number[] = [];
  for (const photo of photos) {
    photoIds.push(
      await insertPhoto(connection, {
        ...photo,
        ...link,
        issueId: own.issue.id,
        uploadedBy: contractor.id,
        deviceTime: form.device_time,
        receivedAt,
        latitude: form.device_lat,
        longitude: form.device_lng,
        accuracyM: form.device_accuracy_m,
      }),
    );
  }
  await insertRequestId(
    connection,
    contractor.id,
    form.client_request_id,
    record.entityType,
    entityId,
  );
  await insertAuditEntry(connection, {
    actor: contractor,
    ...record,
    entityId,
    issueId: own.issue.id,
    evidenceRefs: photoIds.map((id) => `photo:${id}`).join(","),
  });
  await flagLocation(context, link);
  return photoIds;
}

async function flagLocation(
  { connection, own, form, locationCheck }: EvidenceContext,
  link: { progressUpdateId: number } | { submissionId: number },
): Promise<void> {
  const device =
    form.device_lat === undefined || form.device_lng === undefined
      ? null
      : { latitude: form.device_lat, longitude: form.device_lng };
  const mismatch = checkLocation(
    own.issue,
    device,
    form.device_accuracy_m ?? null,
    locationCheck,
  ).find(({ type }) => type === "LOCATION_MISMATCH");
  if (mismatch) {
    const name =
      "submissionId" in link ? "Repair submission" : "Progress photo";
    await raiseJobFlag(
      connection,
      own.issue.id,
      "LOCATION_MISMATCH",
      `${name}: ${mismatch.reason}`,
      { ...link, assignmentId: own.job.id },
    );
  }
}

async function pauseForSubmission(
  connection: Connection,
  contractor: User,
  job: Assignment,
): Promise<void> {
  const deadline = currentDeadline(job);
  const reason = "SMKC is checking the submitted repair";
  await insertDeadlineEvent(connection, {
    assignmentId: job.id,
    type: "PAUSED",
    pauseCause: "SUBMISSION",
    deadline,
    reason,
    createdBy: contractor.id,
  });
  await insertAuditEntry(connection, {
    actor: contractor,
    action: "DEADLINE_PAUSED",
    entityType: "ASSIGNMENT",
    entityId: job.id,
    issueId: job.issueId,
    oldValue: deadline,
    newValue: deadline,
    reason,
  });
}

// A photo that arrives after the check in the evening still counts for its day.
async function closeMissedProgress(
  connection: Connection,
  { issue, job }: OwnJob,
  day: Day,
): Promise<void> {
  const flagId = await findOpenMissedProgress(connection, job.id, day);
  if (flagId === undefined) {
    return;
  }
  const reason = "The photo arrived later the same day";
  await clearFlagBySystem(connection, flagId, reason);
  await insertAuditEntry(connection, {
    action: "FLAG_CLEARED",
    entityType: "ISSUE_FLAG",
    entityId: flagId,
    issueId: issue.id,
    oldValue: "MISSED_PROGRESS",
    reason,
  });
}
