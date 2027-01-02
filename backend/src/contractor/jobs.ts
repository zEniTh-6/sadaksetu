import type { Connection } from "oracledb";
import {
  findIssueAssignments,
  insertDeadlineEvent,
  setPhoneStart,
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
import {
  correctedTime,
  findTimeProblem,
  progressDay,
  type PhoneTimeConfig,
} from "../domain/phoneTime";
import type { Day } from "../domain/workingDays";
import { HttpError } from "../errors";
import { checkPhoto, type CheckedPhoto } from "../issues/photo";
import { raiseJobFlag, startedLateReason } from "../issues/systemFlags";
import { currentDeadline } from "../officer/assignments";
import type { ProgressForm, StartForm, SubmissionForm } from "./forms";

interface OwnJob {
  issue: Issue;
  job: Assignment;
}

export interface EvidenceChecks {
  locationCheck: LocationCheckConfig;
  phoneTime: PhoneTimeConfig;
}

interface Upload {
  content: Buffer | undefined;
  capturedAt: Date;
}

// Someone else's job looks the same as one that does not exist. Of an own job
// that has ended, the contractor is told what happened to it.
async function lockOwnJob(
  connection: Connection,
  contractor: User,
  issueId: number,
  jobId: number | undefined,
): Promise<OwnJob> {
  const issue = await lockIssue(connection, issueId);
  const jobs = issue ? await findIssueAssignments(connection, issueId) : [];
  const own = jobs.filter(
    (job) => job.contractor.id === contractor.contractorId,
  );
  const open = jobs.find((job) => !job.endedAt);
  const wanted = own.find((job) => job.id === (jobId ?? open?.id));
  if (!issue || !wanted) {
    throw new HttpError(404, "Not found");
  }
  if (wanted.endedAt) {
    throw new HttpError(
      409,
      endedText(issue, own.includes(open!)),
      "ISSUE_CHANGED",
    );
  }
  return { issue, job: wanted };
}

function endedText(issue: Issue, hasNewJob: boolean): string {
  if (hasNewJob) {
    return "This issue was reopened or assigned again after this was made. Open the job and make it again.";
  }
  if (issue.closure) {
    return "This job was cancelled, because SMKC closed the report.";
  }
  return issue.status === "RESOLVED"
    ? "This job has ended, because the repair was approved."
    : "This job is no longer yours. SMKC gave it to another contractor or took it back.";
}

// The official start is when this arrives. The phone can send it later, so its
// own time is kept next to it.
export async function startWork(
  contractor: User,
  issueId: number,
  form: StartForm,
  receivedAt: Date,
  phoneTime: PhoneTimeConfig,
): Promise<void> {
  await withTransaction(async (connection) => {
    const { issue, job } = await lockOwnJob(
      connection,
      contractor,
      issueId,
      form.jobId,
    );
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
    if (form.startedAt) {
      await savePhoneStart(connection, job, form, receivedAt, phoneTime);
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

async function savePhoneStart(
  connection: Connection,
  { id, issueId }: Assignment,
  { startedAt, deviceTime }: StartForm,
  receivedAt: Date,
  phoneTime: PhoneTimeConfig,
): Promise<void> {
  await setPhoneStart(connection, id, startedAt!, deviceTime);
  const problem = findTimeProblem(
    { at: startedAt!, deviceTime, receivedAt },
    phoneTime,
  );
  if (problem) {
    await raiseJobFlag(
      connection,
      issueId,
      "TIME_MISMATCH",
      `Start of work: ${problem}`,
      { assignmentId: id },
    );
  }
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
  checks: EvidenceChecks,
): Promise<boolean> {
  const photos = await checkUploads([
    { content, capturedAt: form.captured_at },
  ]);
  return withTransaction(async (connection) => {
    const own = await lockForEvidence(
      connection,
      contractor,
      issueId,
      form,
      "PROGRESS_UPDATE",
    );
    if (!own) {
      return false;
    }
    refuseWithoutWork(own, "A progress photo is not needed");
    const { job } = own;
    const workDate = dayOf(photos[0], form, job, receivedAt);
    const progressUpdateId = await insertProgressUpdate(connection, {
      assignmentId: job.id,
      workDate,
      note: form.note,
      isLocationMissing: form.device_lat === undefined,
      userId: contractor.id,
    });
    const link = { kind: "PROGRESS" as const, progressUpdateId };
    const { hasTimeProblem } = await saveEvidence(
      { connection, contractor, own, form, receivedAt, checks },
      { action: "PROGRESS_ADDED", entityType: "PROGRESS_UPDATE" },
      progressUpdateId,
      photos,
      link,
    );
    if (!hasTimeProblem) {
      await closeMissedProgress(connection, own, workDate);
    }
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
  checks: EvidenceChecks,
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
      form,
      "REPAIR_SUBMISSION",
    );
    if (!own) {
      return false;
    }
    refuseWithoutWork(own, "This repair is already submitted");
    const { issue, job } = own;
    const workDate = dayOf(photos.at(-1)!, form, job, receivedAt);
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
    const { photoIds, hasTimeProblem } = await saveEvidence(
      { connection, contractor, own, form, receivedAt, checks },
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
    if (!hasTimeProblem) {
      await closeMissedProgress(connection, own, workDate);
    }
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

function dayOf(
  { capturedAt }: { capturedAt: Date },
  { device_time: deviceTime }: ProgressForm | SubmissionForm,
  { startedAt }: Assignment,
  receivedAt: Date,
): Day {
  const takenAt = correctedTime({ at: capturedAt, deviceTime, receivedAt });
  return progressDay(takenAt, startedAt!, receivedAt);
}

// Returns null if this request was saved before. Two copies of the same request
// wait for each other here. A saved one is found first, because the job can have
// ended before the phone heard that it was saved.
async function lockForEvidence(
  connection: Connection,
  contractor: User,
  issueId: number,
  form: ProgressForm | SubmissionForm,
  entityType: "PROGRESS_UPDATE" | "REPAIR_SUBMISSION",
): Promise<OwnJob | null> {
  await lockUser(connection, contractor.id);
  const requestId = form.client_request_id;
  if (!(await isRequestIdUsed(connection, contractor.id, requestId))) {
    return lockOwnJob(connection, contractor, issueId, form.job_id);
  }
  const savedId = await findEntityByRequestId(
    connection,
    contractor.id,
    requestId,
    entityType,
  );
  const sent = await findEvidence(connection, issueId);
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
  checks: EvidenceChecks;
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
): Promise<{ photoIds: number[]; hasTimeProblem: boolean }> {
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
  const hasTimeProblem = await flagTime(context, photos, link);
  return { photoIds, hasTimeProblem };
}

// One flag is enough for all photos that were sent together.
async function flagTime(
  { connection, own, form, receivedAt, checks }: EvidenceContext,
  photos: { capturedAt: Date }[],
  link: { progressUpdateId: number } | { submissionId: number },
): Promise<boolean> {
  const { device_time: deviceTime } = form;
  const [problem] = photos.flatMap(({ capturedAt }) => {
    const times = { at: capturedAt, deviceTime, receivedAt };
    return (
      findTimeProblem(times, checks.phoneTime) ??
      (isBeforeStart(correctedTime(times), own.job, checks.phoneTime)
        ? "The photo was taken before the work started"
        : [])
    );
  });
  if (problem === undefined) {
    return false;
  }
  await raiseJobFlag(
    connection,
    own.issue.id,
    "TIME_MISMATCH",
    `${evidenceName(link)}: ${problem}`,
    { ...link, assignmentId: own.job.id },
  );
  return true;
}

// A start without signal arrives later than it was made, so the phone's time of
// the start counts here.
function isBeforeStart(
  takenAt: Date,
  { startedAt, phoneStartedAt, phoneClockAt }: Assignment,
  { clockLimitMinutes }: PhoneTimeConfig,
): boolean {
  const began = phoneStartedAt
    ? correctedTime({
        at: phoneStartedAt,
        deviceTime: phoneClockAt,
        receivedAt: startedAt!,
      })
    : startedAt!;
  return takenAt.getTime() < began.getTime() - clockLimitMinutes * 60_000;
}

function evidenceName(
  link: { progressUpdateId: number } | { submissionId: number },
): string {
  return "submissionId" in link ? "Repair submission" : "Progress photo";
}

async function flagLocation(
  { connection, own, form, checks }: EvidenceContext,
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
    checks.locationCheck,
  ).find(({ type }) => type === "LOCATION_MISMATCH");
  if (mismatch) {
    await raiseJobFlag(
      connection,
      own.issue.id,
      "LOCATION_MISMATCH",
      `${evidenceName(link)}: ${mismatch.reason}`,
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

// A photo that arrives after the check of its day closes the alert of that day.
async function closeMissedProgress(
  connection: Connection,
  { issue, job }: OwnJob,
  day: Day,
): Promise<void> {
  const flagId = await findOpenMissedProgress(connection, job.id, day);
  if (flagId === undefined) {
    return;
  }
  const reason = "A photo of this day arrived later";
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
