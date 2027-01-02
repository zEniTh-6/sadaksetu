import type { Connection } from "oracledb";
import type { Config } from "../config";
import { findOpenAssignment, type Assignment } from "../db/assignments";
import { insertAuditEntry } from "../db/auditLog";
import { findSubmission, type SubmissionToDecide } from "../db/evidence";
import {
  findEntityByRequestId,
  insertRequestId,
  isRequestIdUsed,
} from "../db/idempotencyKeys";
import { findOpenRepairMismatch, hasJobFlag } from "../db/issueFlags";
import { findEvidencePhotos, insertPhoto } from "../db/issuePhotos";
import { lockIssue, type Issue } from "../db/issues";
import { insertJob } from "../db/jobs";
import { insertNotification } from "../db/notifications";
import { withTransaction } from "../db/pool";
import {
  findSubmissionVisits,
  finishVisit,
  insertVisit,
  markUncertainPlace,
  type RepairVisit,
} from "../db/siteInspections";
import { findActiveAdmins, lockUser, type User } from "../db/users";
import { checkLocation } from "../domain/locationCheck";
import { findTimeProblem } from "../domain/phoneTime";
import {
  differsFromEarlier,
  latestRequest,
  type Finding,
} from "../domain/repairDecision";
import { HttpError } from "../errors";
import { checkPhoto } from "../issues/photo";
import { raiseJobFlag } from "../issues/systemFlags";
import type { FindingForm, SitePhotoForm } from "./verificationForms";

type VerificationSettings = Pick<
  Config,
  "verification" | "locationCheck" | "reports"
>;

export const FINDING_NAMES: Record<Finding, string> = {
  REPAIRED: "Repaired",
  PARTLY_REPAIRED: "Partly repaired",
  NOT_REPAIRED: "Not repaired",
};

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

export function refuseDecided({ state }: SubmissionToDecide): void {
  if (state !== "SUBMITTED") {
    throw new HttpError(
      409,
      state === "APPROVED"
        ? "This repair is already approved."
        : "This repair is already rejected.",
      "ISSUE_CHANGED",
    );
  }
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
  refuseDecided(submission);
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

// What was made before the Admin asked for another visit does not answer that
// request.
function refuseOldVisit(visits: RepairVisit[], revisitId: number | null): void {
  if (latestRequest(visits) !== revisitId) {
    throw new HttpError(
      409,
      "An Admin asked for another visit after this was made. Visit the place again.",
      "ISSUE_CHANGED",
    );
  }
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
    refuseOldVisit(repair.visits, form.revisit_id ?? null);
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
    await recordTime(connection, repair, visitId, form, receivedAt, settings);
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

// A visit that was started before the Admin asked for another one stays as it is.
function findOpenVisit(
  visits: RepairVisit[],
  officer: User,
): RepairVisit | undefined {
  const request = latestRequest(visits);
  return visits.find(
    (visit) =>
      visit.officerId === officer.id &&
      !visit.finishedAt &&
      visit.revisitOf === request,
  );
}

async function findOrStartVisit(
  connection: Connection,
  officer: User,
  { issue, submission, visits }: WaitingRepair,
  maxPhotos: number,
): Promise<number> {
  const open = findOpenVisit(visits, officer);
  if (!open) {
    return insertVisit(connection, {
      issueId: issue.id,
      submissionId: submission.id,
      officerId: officer.id,
      revisitOf: latestRequest(visits),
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

// One flag for each visit.
async function recordTime(
  connection: Connection,
  { issue, submission, job }: WaitingRepair,
  visitId: number,
  form: SitePhotoForm,
  receivedAt: Date,
  { reports }: VerificationSettings,
): Promise<void> {
  const problem = findTimeProblem(
    { at: form.captured_at, deviceTime: form.device_time, receivedAt },
    reports.phoneTime,
  );
  const subject = {
    assignmentId: job.id,
    submissionId: submission.id,
    inspectionId: visitId,
  };
  if (problem && !(await hasJobFlag(connection, "TIME_MISMATCH", subject))) {
    await raiseJobFlag(
      connection,
      issue.id,
      "TIME_MISMATCH",
      `Site photo of the Officer: ${problem}`,
      subject,
    );
  }
}

export async function saveFinding(
  officer: User,
  submissionId: number,
  form: FindingForm,
  settings: VerificationSettings,
): Promise<number> {
  return withTransaction(async (connection) => {
    await lockUser(connection, officer.id);
    const issue = await lockIssueOfSubmission(connection, submissionId);
    if (await isRequestIdUsed(connection, officer.id, form.clientRequestId)) {
      await checkRepeatedFinding(connection, officer, submissionId, form);
      return issue.id;
    }
    const repair = await loadWaitingRepair(
      connection,
      officer,
      issue,
      submissionId,
      settings,
    );
    refuseOldVisit(repair.visits, form.revisitId);
    const visitId = findOpenVisit(repair.visits, officer)?.id;
    if (visitId === undefined) {
      throw new HttpError(409, "Take a new site photo first.");
    }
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
    await insertRequestId(
      connection,
      officer.id,
      form.clientRequestId,
      "FINDING",
      visitId,
    );
    await insertAuditEntry(connection, {
      actor: officer,
      action: "FINDING_SAVED",
      entityType: "SITE_INSPECTION",
      entityId: visitId,
      issueId: issue.id,
      newValue: form.finding,
      reason: isDifferent ? form.differenceReason : undefined,
      evidenceRefs: `submission:${submissionId}`,
    });
    if (form.finding === "NOT_REPAIRED") {
      await raiseMismatch(connection, repair, visitId);
    }
    if (form.finding === "REPAIRED") {
      const photos = await findEvidencePhotos(connection, issue.id);
      for (const { id, inspectionId } of photos) {
        if (inspectionId === visitId) {
          const { aiJobAttempts } = settings.reports;
          await insertJob(connection, "DAMAGE_CHECK", id, aiJobAttempts);
        }
      }
    }
    await notifyAdmins(connection, issue.id, form.finding);
    return issue.id;
  });
}

async function checkRepeatedFinding(
  connection: Connection,
  officer: User,
  submissionId: number,
  { clientRequestId }: FindingForm,
): Promise<void> {
  const visitId = await findEntityByRequestId(
    connection,
    officer.id,
    clientRequestId,
    "FINDING",
  );
  const visits = await findSubmissionVisits(connection, submissionId);
  if (!visits.some(({ id }) => id === visitId)) {
    throw new HttpError(409, "This clientRequestId was used before.");
  }
}

async function raiseMismatch(
  connection: Connection,
  { issue, submission, job }: WaitingRepair,
  visitId: number,
): Promise<void> {
  if (await findOpenRepairMismatch(connection, submission.id)) {
    return;
  }
  await raiseJobFlag(
    connection,
    issue.id,
    "REPAIR_MISMATCH",
    "The contractor submitted a repair, but the Officer did not find it on site",
    {
      assignmentId: job.id,
      submissionId: submission.id,
      inspectionId: visitId,
    },
  );
}

async function notifyAdmins(
  connection: Connection,
  issueId: number,
  finding: Finding,
): Promise<void> {
  for (const userId of await findActiveAdmins(connection)) {
    await insertNotification(connection, {
      userId,
      issueId,
      eventType: "REPAIR_CHECKED",
      message: FINDING_NAMES[finding],
    });
  }
}
