import type { ClosureType, FlagType, IssueStatus } from "@sadaksetu/tokens";
import type { messages } from "@/messages";
import { getJson, postJson } from "./api";

export interface Flag {
  id: number;
  type: FlagType;
  reason: string;
  relatedIssueId: number | null;
  raisedAt: string;
  confirmation: { reason: string; confirmedAt: string } | null;
}

export interface IssueSummary {
  id: number;
  reference: string;
  status: IssueStatus;
  description: string;
  latitude: number;
  longitude: number;
  closure: { type: ClosureType; reason: string; closedAt: string } | null;
  photoUrl: string;
  thumbnailUrl: string;
  createdAt: string;
}

export interface Support {
  distinctSupporters: number;
  firstSupportAt: string | null;
  lastSupportAt: string | null;
}

export interface QueueIssue extends IssueSummary, Support {
  flags: Flag[];
}

export interface PossibleDuplicate extends IssueSummary {
  distanceM: number;
}

export interface ReviewIssue extends QueueIssue {
  timeline: { status: IssueStatus; reason: string | null; changedAt: string }[];
  reporter: { fullName: string; phone: string };
  photo: {
    id: number;
    isPublic: boolean;
    capturedAt: string | null;
    deviceTime: string | null;
    receivedAt: string;
    latitude: number | null;
    longitude: number | null;
    accuracyM: number | null;
  };
  deviceDistanceM: number | null;
  duplicateOf: number | null;
  duplicates: number[];
  infoRequests: {
    id: number;
    question: string;
    answer: string | null;
    createdAt: string;
  }[];
  possibleDuplicates: PossibleDuplicate[];
}

export interface Queue {
  issues: QueueIssue[];
  page: number;
  pageSize: number;
  total: number;
}

export type RejectReason = keyof typeof messages.reject.reasons;

export function getQueue(page: number): Promise<Queue> {
  return getJson(`/officer/queue?page=${page}`);
}

export async function getReview(id: number): Promise<ReviewIssue> {
  const { issue } = await getJson<{ issue: ReviewIssue }>(
    `/officer/issues/${id}`,
  );
  return issue;
}

async function act(
  id: number,
  action: string,
  body?: object,
): Promise<ReviewIssue> {
  const { issue } = await postJson<{ issue: ReviewIssue }>(
    `/officer/issues/${id}/${action}`,
    body,
  );
  return issue;
}

export const acceptIssue = (id: number) => act(id, "accept");

export const rejectIssue = (
  id: number,
  reason: RejectReason,
  details: string,
) => act(id, "reject", { reason, details });

export const linkDuplicate = (
  id: number,
  mainIssueId: number,
  reason: string,
) => act(id, "link-duplicate", { mainIssueId, reason });

export const requestInfo = (
  id: number,
  message: string,
  clientRequestId: string,
) => act(id, "request-info", { message, clientRequestId });

export const reviewFlag = (
  id: number,
  flagId: number,
  action: "clear" | "confirm",
  reason: string,
) => act(id, `flags/${flagId}/${action}`, { reason });

// The same form as in the API, for ids that come without a reference.
export function issueReference(id: number): string {
  return `SMKC-${String(id).padStart(6, "0")}`;
}
