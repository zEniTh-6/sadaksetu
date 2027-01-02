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

export interface Waiting {
  waitingFor: "VISIT" | "DECISION";
  waitingSince: string;
  // Why an Admin asked for another visit.
  revisitReason: string | null;
}

interface WaitingRepair extends RepairIssue, Waiting {
  submissionId: number;
  submittedAt: string;
}

export interface LateArrival {
  takenAt: string;
  receivedAt: string;
  deadline: string;
}

export interface RepairToDecide extends WaitingRepair {
  lateArrival: LateArrival | null;
  finding: Finding;
}

export interface RepairToVisit extends WaitingRepair {
  ownVisit: "NONE" | "STARTED" | "FINISHED";
}

export interface RepairPhoto {
  id: number;
  // null if it can never be public, missing on photos about a dispute.
  isPublic?: boolean | null;
  // By the phone, and corrected by the difference of its clock.
  capturedAt: string | null;
  takenAt?: string | null;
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
  notes: string | null;
  isFarAway: boolean;
  isLocationMissing: boolean;
  flags: Flag[];
  startedAt: string;
  finishedAt: string | null;
  revisitAskedAt: string | null;
  revisitReason: string | null;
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
  lateArrival: LateArrival | null;
  decidedAt: string | null;
  decisionReason: string | null;
  decidedFinding: Finding | null;
  completedAt: string | null;
  isOnTime: boolean | null;
  flags: Flag[];
  photos: RepairPhoto[];
  visits: Visit[];
  decision: {
    visitId: number | null;
    finding: Finding | null;
    isRevisitAsked: boolean;
    needsApprovalReason: boolean;
  };
}

export type Submission = HiddenSubmission | OpenSubmission;

export interface RepairDetails extends RepairIssue {
  reportPhoto: RepairPhoto;
  flags: Flag[];
  waiting: Waiting | null;
  mayVerify: boolean;
  submissions: Submission[];
}

export async function getRepairsToVisit(): Promise<RepairToVisit[]> {
  const { visits } = await getJson<{ visits: RepairToVisit[] }>(
    "/officer/visits",
  );
  return visits;
}

export async function getRepairsToDecide(): Promise<RepairToDecide[]> {
  const { repairs } = await getJson<{ repairs: RepairToDecide[] }>(
    "/admin/repairs",
  );
  return repairs;
}

// An Officer may not see everything yet, an Admin may.
export async function getRepairs(
  issueId: number,
  role: "OFFICER" | "ADMIN",
): Promise<RepairDetails> {
  const { issue } = await getJson<{ issue: RepairDetails }>(
    role === "ADMIN"
      ? `/admin/repairs/${issueId}`
      : `/officer/issues/${issueId}/repairs`,
  );
  return issue;
}

// The visit says which finding the Admin has seen.
export async function decideRepair(
  issueId: number,
  action: "approve" | "reject" | "ask-visit",
  visitId: number,
  reason: string,
): Promise<RepairDetails> {
  const { issue } = await postJson<{ issue: RepairDetails }>(
    `/admin/repairs/${issueId}/${action}`,
    { visitId, reason },
  );
  return issue;
}
