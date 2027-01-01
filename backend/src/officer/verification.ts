import type { Connection } from "oracledb";
import type { Config } from "../config";
import {
  completeAssignment,
  findOpenAssignment,
  insertDeadlineEvent,
  type Assignment,
} from "../db/assignments";
import { insertAuditEntry } from "../db/auditLog";
import {
  decideSubmission,
  findSubmission,
  type SubmissionToDecide,
} from "../db/evidence";
import {
  findEntityByRequestId,
  insertRequestId,
  isRequestIdUsed,
} from "../db/idempotencyKeys";
import { hasOpenRepairMismatch } from "../db/issueFlags";
import { findEvidencePhotos, insertPhoto } from "../db/issuePhotos";
import { lockIssue, setFeedbackEnd, type Issue } from "../db/issues";
import { findSupporters } from "../db/issueSupports";
import { insertNotification } from "../db/notifications";
import { withTransaction } from "../db/pool";
import {
  findSubmissionVisits,
  findVisit,
  finishVisit,
  insertVisit,
  markUncertainPlace,
  type RepairVisit,
} from "../db/siteInspections";
import { findActiveAdmins, lockUser, type User } from "../db/users";
import { deadlineAfterResume, readClock } from "../domain/deadlineClock";
import { changeStatus } from "../domain/issueStatus";
import { checkLocation } from "../domain/locationCheck";
import {
  checkApproval,
  checkRejection,
  differsFromEarlier,
} from "../domain/repairDecision";
import { HttpError } from "../errors";
import { checkPhoto } from "../issues/photo";
import { raiseJobFlag } from "../issues/systemFlags";
import { currentDeadline, loadCalendar, noWorkingDay } from "./assignments";
import type { FindingForm, SitePhotoForm } from "./verificationForms";

export type VerificationSettings = Pick<
  Config,
  "verification" | "locationCheck" | "deadlines"
>;

interface WaitingRepair {
  issue: Issue;
  submission: SubmissionToDecide;
  job: Assignment;
  visits: RepairVisit[];
}

export function mayVerify(
  officerId: number,
  job: Pick<Assignment, "assignedBy">,
  { verification }: Pick<Config, "verification">,
): boolean {
  return verification.assignerMayVerify || job.assignedBy !== officerId;
}

async function lockIssueOfSubmission(
  connection: Connection,
  submissionId: number,
): Promise<Issue> {
  const found = await findSubmission(connection, submissionId);
  const issue = found && (await lockIssue(connection, found.issueId));
  if (!issue) {
    throw new HttpError(404, "Not found");
  }
  return issue;
}

async function loadWaitingRepair(
  connection: Connection,
  officer: User,
  issue: Issue,
  submissionId: number,
  settings: VerificationSettings,
): Promise<WaitingRepair> {
  // Read again, now that nobody else can change it.
  const submission = (await findSubmission(connection, submissionId))!;
  if (submission.state !== "SUBMITTED") {
    throw new HttpError(
      409,
      submission.state === "APPROVED"
        ? "This repair is already approved."
        : "This repair is already rejected.",
    );
  }
  const job = (await findOpenAssignment(connection, issue.id))!;
  if (!mayVerify(officer.id, job, settings)) {
    throw new HttpError(
      403,
      "You assigned this job, so another Officer has to check the repair.",
    );
  }
  const visits = await findSubmissionVisits(connection, submissionId);
  return { issue, submission, job, visits };
}

// The first photo starts a visit. More photos belong to it until the finding is
// saved.
export async function addSitePhoto(
  officer: User,
  submissionId: number,
  form: SitePhotoForm,
  content: Buffer | undefined,
  receivedAt: Date,
  settings: VerificationSettings,
): Promise<{ issueId: number; isNew: boolean }> {
  const photo = await checkPhoto(content);
  return withTransaction(async (connection) => {
    await lockUser(connection, officer.id);
    const issue = await lockIssueOfSubmission(connection, submissionId);
    const requestId = form.client_request_id;
    if (await isRequestIdUsed(connection, officer.id, requestId)) {
      await checkRepeatedPhoto(connection, officer, submissionId, requestId);
      return { issueId: issue.id, isNew: false };
    }
    const repair = await loadWaitingRepair(
      connection,
      officer,
      issue,
      submissionId,
      settings,
    );
    const visitId = await findOrStartVisit(
      connection,
      officer,
      repair,
      settings.verification.maxSitePhotos,
    );
    const photoId = await insertPhoto(connection, {
      ...photo,
      kind: "INSPECTION",
      inspectionId: visitId,
      issueId: issue.id,
      uploadedBy: officer.id,
      capturedAt: form.captured_at,
      deviceTime: form.device_time,
      receivedAt,
      latitude: form.device_lat,
      longitude: form.device_lng,
      accuracyM: form.device_accuracy_m,
    });
    await insertRequestId(
      connection,
      officer.id,
      requestId,
      "SITE_PHOTO",
      photoId,
    );
    await insertAuditEntry(connection, {
      actor: officer,
      action: "SITE_PHOTO_ADDED",
      entityType: "SITE_INSPECTION",
      entityId: visitId,
      issueId: issue.id,
      evidenceRefs: `photo:${photoId},submission:${submissionId}`,
    });
    await recordPlace(connection, repair, visitId, form, settings);
    return { issueId: issue.id, isNew: true };
  });
}

async function checkRepeatedPhoto(
  connection: Connection,
  officer: User,
  submissionId: number,
  requestId: string,
): Promise<void> {
  const photoId = await findEntityByRequestId(
    connection,
    officer.id,
    requestId,
    "SITE_PHOTO",
  );
  const visits = await findSubmissionVisits(connection, submissionId);
  const photos = visits[0]
    ? await findEvidencePhotos(connection, visits[0].issueId)
    : [];
  const photo = photos.find(({ id }) => id === photoId);
  if (!visits.some(({ id }) => id === photo?.inspectionId)) {
    throw new HttpError(409, "This client_request_id was used before.");
  }
}

async function findOrStartVisit(
  connection: Connection,
  officer: User,
  { issue, submission, visits }: WaitingRepair,
  maxPhotos: number,
): Promise<number> {
  const open = visits.find(
    (visit) => visit.officerId === officer.id && !visit.finishedAt,
  );
  if (!open) {
    return insertVisit(connection, {
      issueId: issue.id,
      submissionId: submission.id,
      officerId: officer.id,
    });
  }
  const photos = await findEvidencePhotos(connection, issue.id);
  const count = photos.filter((photo) => photo.inspectionId === open.id).length;
  if (count >= maxPhotos) {
    throw new HttpError(
      409,
      `A visit can have ${maxPhotos} photos. Save what you found.`,
    );
  }
  return open.id;
}

// A photo from another place still counts, but approving then needs a reason.
async function recordPlace(
  connection: Connection,
  { issue, submission, job, visits }: WaitingRepair,
  visitId: number,
  form: SitePhotoForm,
  { locationCheck }: VerificationSettings,
): Promise<void> {
  if (form.device_lat === undefined || form.device_lng === undefined) {
    await markUncertainPlace(connection, visitId, "is_location_missing");
    return;
  }
  const mismatch = checkLocation(
    issue,
    { latitude: form.device_lat, longitude: form.device_lng },
    form.device_accuracy_m ?? null,
    locationCheck,
  ).find(({ type }) => type === "LOCATION_MISMATCH");
  const isKnown = visits.some(
    ({ id, isFarAway }) => id === visitId && isFarAway,
  );
  if (!mismatch || isKnown) {
    return;
  }
  await markUncertainPlace(connection, visitId, "is_far_away");
  await raiseJobFlag(
    connection,
    issue.id,
    "LOCATION_MISMATCH",
    `Site photo of the Officer: ${mismatch.reason}`,
    {
      assignmentId: job.id,
      submissionId: submission.id,
      inspectionId: visitId,
    },
  );
}

export async function saveFinding(
  officer: User,
  visitId: number,
  form: FindingForm,
  settings: VerificationSettings,
): Promise<number> {
  return withTransaction(async (connection) => {
    const found = await findVisit(connection, visitId);
    // Another Officer's visit looks the same as one that does not exist.
    if (!found || found.officerId !== officer.id) {
      throw new HttpError(404, "Not found");
    }
    const issue = await lockIssueOfSubmission(connection, found.submissionId);
    const visit = (await findVisit(connection, visitId))!;
    if (visit.finishedAt) {
      refuseOtherFinding(visit, form);
      return issue.id;
    }
    const repair = await loadWaitingRepair(
      connection,
      officer,
      issue,
      visit.submissionId,
      settings,
    );
    const isDifferent = differsFromEarlier(form.finding, repair.visits);
    if (isDifferent && !form.differenceReason) {
      throw new HttpError(
        400,
        "An earlier visit found something else. Say why your finding differs.",
      );
    }
    await finishVisit(connection, visitId, {
      ...form,
      differenceReason: isDifferent ? form.differenceReason : undefined,
    });
    await insertAuditEntry(connection, {
      actor: officer,
      action: "FINDING_SAVED",
      entityType: "SITE_INSPECTION",
      entityId: visitId,
      issueId: issue.id,
      newValue: form.finding,
      reason: isDifferent ? form.differenceReason : undefined,
      evidenceRefs: `submission:${visit.submissionId}`,
    });
    if (form.finding === "NOT_REPAIRED") {
      await alertAdmins(connection, repair, visitId);
    }
    return issue.id;
  });
}

function refuseOtherFinding(visit: RepairVisit, form: FindingForm): void {
  const isSame =
    visit.finding === form.finding &&
    visit.lengthM === (form.lengthM ?? null) &&
    visit.widthM === (form.widthM ?? null) &&
    visit.notes === (form.notes ?? null);
  if (!isSame) {
    throw new HttpError(
      409,
      "This finding is already saved. Take a new site photo to change it.",
    );
  }
}

async function alertAdmins(
  connection: Connection,
  { issue, submission, job }: WaitingRepair,
  visitId: number,
): Promise<void> {
  if (await hasOpenRepairMismatch(connection, submission.id)) {
    return;
  }
  const reason =
    "The contractor submitted a repair, but the Officer did not find it on site";
  await raiseJobFlag(connection, issue.id, "REPAIR_MISMATCH", reason, {
    assignmentId: job.id,
    submissionId: submission.id,
    inspectionId: visitId,
  });
  for (const userId of await findActiveAdmins(connection)) {
    await insertNotification(connection, {
      userId,
      issueId: issue.id,
      eventType: "REPAIR_MISMATCH",
      message: reason,
    });
  }
}

export async function approveRepair(
  officer: User,
  submissionId: number,
  reason: string | undefined,
  settings: VerificationSettings,
): Promise<number> {
  return withTransaction(async (connection) => {
    const issue = await lockIssueOfSubmission(connection, submissionId);
    const repair = await loadWaitingRepair(
      connection,
      officer,
      issue,
      submissionId,
      settings,
    );
    checkApproval(officer.id, repair.visits, reason);

    const { job, submission } = repair;
    await decideSubmission(
      connection,
      submissionId,
      "APPROVED",
      officer.id,
      reason,
    );
    await auditDecision(connection, officer, repair, "REPAIR_APPROVED", reason);
    // Without the reason, because citizens see the status history.
    await changeStatus(connection, officer, issue.id, "RESOLVED");
    await setFeedbackEnd(
      connection,
      issue.id,
      settings.verification.feedbackWindowDays,
    );
    // The time the contractor was done, not the time of this decision.
    const { isOverdue } = readClock(
      job.events,
      submission.sentAt,
      issue.priority!,
      await loadCalendar(connection, settings.deadlines),
    );
    await completeAssignment(connection, job.id, submission.sentAt, !isOverdue);
    await notifyResolved(connection, issue, job);
    return issue.id;
  });
}

async function notifyResolved(
  connection: Connection,
  issue: Issue,
  job: Assignment,
): Promise<void> {
  const supporters = await findSupporters(connection, issue.id);
  for (const userId of new Set([issue.reporterId, ...supporters])) {
    await insertNotification(connection, {
      userId,
      issueId: issue.id,
      eventType: "ISSUE_RESOLVED",
    });
  }
  await insertNotification(connection, {
    userId: job.contractor.userId,
    issueId: issue.id,
    eventType: "REPAIR_APPROVED",
  });
}

export async function rejectRepair(
  officer: User,
  submissionId: number,
  reason: string,
  settings: VerificationSettings,
): Promise<number> {
  return withTransaction(async (connection) => {
    const issue = await lockIssueOfSubmission(connection, submissionId);
    const repair = await loadWaitingRepair(
      connection,
      officer,
      issue,
      submissionId,
      settings,
    );
    checkRejection(officer.id, repair.visits);

    await decideSubmission(
      connection,
      submissionId,
      "REJECTED",
      officer.id,
      reason,
    );
    await auditDecision(connection, officer, repair, "REPAIR_REJECTED", reason);
    await endSubmissionPause(connection, officer, repair, settings);
    await insertNotification(connection, {
      userId: repair.job.contractor.userId,
      issueId: issue.id,
      eventType: "REPAIR_REJECTED",
      message: reason,
    });
    return issue.id;
  });
}

async function auditDecision(
  connection: Connection,
  officer: User,
  { issue, submission, visits }: WaitingRepair,
  action: "REPAIR_APPROVED" | "REPAIR_REJECTED",
  reason: string | undefined,
): Promise<void> {
  const own = visits.findLast(
    (visit) => visit.officerId === officer.id && visit.finishedAt,
  )!;
  await insertAuditEntry(connection, {
    actor: officer,
    action,
    entityType: "REPAIR_SUBMISSION",
    entityId: submission.id,
    issueId: issue.id,
    oldValue: "SUBMITTED",
    newValue: action === "REPAIR_APPROVED" ? "APPROVED" : "REJECTED",
    reason,
    evidenceRefs: `inspection:${own.id}`,
  });
}

// A pause by an Officer goes on until the Officer ends it.
async function endSubmissionPause(
  connection: Connection,
  officer: User,
  { issue, job }: WaitingRepair,
  settings: VerificationSettings,
): Promise<void> {
  const deadline =
    deadlineAfterResume(
      job.events,
      "SUBMISSION",
      new Date(),
      issue.priority!,
      await loadCalendar(connection, settings.deadlines),
    ) ?? noWorkingDay();
  const reason = "The submitted repair was rejected";
  await insertDeadlineEvent(connection, {
    assignmentId: job.id,
    type: "RESUMED",
    pauseCause: "SUBMISSION",
    deadline,
    reason,
    createdBy: officer.id,
  });
  await insertAuditEntry(connection, {
    actor: officer,
    action: "DEADLINE_RESUMED",
    entityType: "ASSIGNMENT",
    entityId: job.id,
    issueId: issue.id,
    oldValue: currentDeadline(job),
    newValue: deadline,
    reason,
  });
}
