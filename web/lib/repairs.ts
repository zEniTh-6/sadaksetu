import { getJson, postJson } from "./api";
import type { Flag, IssueSummary } from "./issues";
import type { Priority } from "./priorities";

export type Finding = "REPAIRED" | "PARTLY_REPAIRED" | "NOT_REPAIRED";
export type SubmissionState = "SUBMITTED" | "APPROVED" | "REJECTED";

interface RepairIssue extends IssueSummary {
  priority: Priority;
  priorityName: string;
  deadline: string;
  isPaused: boolean;
  isOverdue: boolean;
  remainingDays: number;
}

export interface WaitingRepair extends RepairIssue {
  submissionId: number;
  submittedAt: string;
  ownVisit: "NONE" | "STARTED" | "FINISHED";
}

export interface RepairPhoto {
  capturedAt: string | null;
  receivedAt: string;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  distanceM: number | null;
  photoUrl: string;
  thumbnailUrl: string;
}

export interface Visit {
  id: number;
  officer: string;
  isOwn: boolean;
  finding: Finding | null;
  differenceReason: string | null;
  lengthM: number | null;
  widthM: number | null;
  notes: string | null;
  isFarAway: boolean;
  isLocationMissing: boolean;
  startedAt: string;
  finishedAt: string | null;
  photos: RepairPhoto[];
}

interface SubmissionBase {
  id: number;
  state: SubmissionState;
  receivedAt: string;
}

// The API says nothing more before the Officer has a site photo.
export interface HiddenSubmission extends SubmissionBase {
  isHidden: true;
}

export interface OpenSubmission extends SubmissionBase {
  isHidden: false;
  contractor: string;
  note: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  completedAt: string | null;
  isOnTime: boolean | null;
  flags: Flag[];
  photos: RepairPhoto[];
  visits: Visit[];
  decision: {
    hasOwnVisit: boolean;
    latestFinding: Finding | null;
    needsApprovalReason: boolean;
  };
}

export type Submission = HiddenSubmission | OpenSubmission;

export interface RepairDetails extends RepairIssue {
  reportPhoto: RepairPhoto;
  flags: Flag[];
  mayVerify: boolean;
  submissions: Submission[];
}

export interface RepairMismatch {
  flagId: number;
  issueId: number;
  reference: string;
  raisedAt: string;
  contractor: string;
  officer: string;
  submissionState: SubmissionState;
}

export async function getWaitingRepairs(): Promise<WaitingRepair[]> {
  const { visits } = await getJson<{ visits: WaitingRepair[] }>(
    "/officer/visits",
  );
  return visits;
}

export async function getRepairs(issueId: number): Promise<RepairDetails> {
  const { issue } = await getJson<{ issue: RepairDetails }>(
    `/officer/issues/${issueId}/repairs`,
  );
  return issue;
}

async function decide(
  submissionId: number,
  action: "approve" | "reject",
  body: object,
): Promise<RepairDetails> {
  const { issue } = await postJson<{ issue: RepairDetails }>(
    `/officer/submissions/${submissionId}/${action}`,
    body,
  );
  return issue;
}

export const approveRepair = (submissionId: number, reason: string) =>
  decide(submissionId, "approve", { reason });

export const rejectRepair = (submissionId: number, reason: string) =>
  decide(submissionId, "reject", { reason });

export async function getRepairMismatches(): Promise<RepairMismatch[]> {
  const { mismatches } = await getJson<{ mismatches: RepairMismatch[] }>(
    "/admin/repair-mismatches",
  );
  return mismatches;
}
