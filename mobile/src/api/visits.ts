import type { FlagType, IssueStatus, Priority } from "@sadaksetu/tokens";
import { callApi } from "./client";
import type { IssueSummary } from "./issues";
import { evidenceForm, type Evidence } from "./jobs";

export type Finding = "REPAIRED" | "PARTLY_REPAIRED" | "NOT_REPAIRED";

interface RepairIssue {
  id: number;
  reference: string;
  status: IssueStatus;
  description: string;
  voice: IssueSummary["voice"];
  latitude: number;
  longitude: number;
  photoUrl: string;
  thumbnailUrl: string;
  createdAt: string;
  priority: Priority;
  priorityName: string;
  deadline: string;
  remainingDays: number;
  isPaused: boolean;
  isOverdue: boolean;
}

export interface Waiting {
  waitingFor: "VISIT" | "DECISION";
  waitingSince: string;
  // Why an Admin asked for another visit.
  revisitReason: string | null;
  // The latest request for another visit. A new visit names it.
  revisitId: number | null;
}

export interface VisitToMake extends RepairIssue, Waiting {
  submissionId: number;
  submittedAt: string;
  ownVisit: "NONE" | "STARTED" | "FINISHED";
  isWaitingLong: boolean;
  // When another Officer started a visit today that has no finding yet.
  otherStartedAt: string | null;
}

export interface RepairPhoto {
  id: number;
  capturedAt: string;
  photoUrl: string;
  thumbnailUrl: string;
  distanceM: number | null;
}

export interface RepairFlag {
  id: number;
  type: FlagType;
  reason: string;
}

export interface Visit {
  id: number;
  officer: string;
  isOwn: boolean;
  // The request that this visit answers.
  revisitOf: number | null;
  finding: Finding | null;
  flags: RepairFlag[];
  isFarAway: boolean;
  isLocationMissing: boolean;
  finishedAt: string | null;
  photos: RepairPhoto[];
}

interface SubmissionBase {
  id: number;
  state: "SUBMITTED" | "APPROVED" | "REJECTED";
  receivedAt: string;
}

// What the contractor sent stays hidden until the Officer has a site photo.
export interface HiddenSubmission extends SubmissionBase {
  isHidden: true;
}

export interface OpenSubmission extends SubmissionBase {
  isHidden: false;
  contractor: string;
  decidedFinding: Finding | null;
  note: string | null;
  flags: RepairFlag[];
  photos: RepairPhoto[];
  visits: Visit[];
}

export interface RepairDetails extends RepairIssue {
  // Null when the last repair is decided.
  waiting: Waiting | null;
  mayVerify: boolean;
  maxSitePhotos: number;
  submissions: (HiddenSubmission | OpenSubmission)[];
}

export interface NewFinding {
  finding: Finding;
  notes: string;
  differenceReason: string;
}

export type NewRecheckFinding = Omit<NewFinding, "differenceReason">;

// When the location of the phone is good enough to order visits by distance.
export interface RouteLimits {
  maxAgeMinutes: number;
  maxErrorM: number;
}

export function findVisits(): Promise<{
  visits: VisitToMake[];
  route: RouteLimits;
}> {
  return callApi("/officer/visits");
}

export async function findRepairs(issueId: string): Promise<RepairDetails> {
  const { issue } = await callApi<{ issue: RepairDetails }>(
    `/officer/issues/${issueId}/repairs`,
  );
  return issue;
}

// Which repair a visit is for, as the phone showed it.
export interface VisitTarget {
  submissionId: number;
  revisitId: number | null;
}

export async function sendSitePhoto(
  { submissionId, revisitId }: VisitTarget,
  evidence: Evidence,
): Promise<void> {
  await callApi(`/officer/submissions/${submissionId}/photos`, {
    method: "POST",
    form: evidenceForm(evidence, "photo", { revisit_id: revisitId }),
  });
}

export async function saveFinding(
  { submissionId, revisitId, finding }: VisitTarget & { finding: NewFinding },
  clientRequestId: string,
): Promise<void> {
  await callApi(`/officer/submissions/${submissionId}/finding`, {
    method: "POST",
    json: { ...finding, revisitId, clientRequestId },
  });
}
