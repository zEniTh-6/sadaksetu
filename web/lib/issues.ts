import type { ClosureType, FlagType, IssueStatus } from "@sadaksetu/tokens";
import type { messages } from "@/messages";
import { getJson, postJson } from "./api";
import type { CheckReason, SiteCheck } from "./siteChecks";
import type { Cause } from "./trackRecord";

export interface Flag {
  id: number;
  type: FlagType;
  reason: string;
  relatedIssueId: number | null;
  raisedAt: string;
  confirmation: { reason: string; confirmedAt: string } | null;
}

export interface Voice {
  language: keyof typeof messages.voice.languages;
  textState:
    "CITIZEN" | "WAITING" | "UNCHECKED" | "NOT_TRANSCRIBED" | "OFFICER";
  // False after the recording was deleted.
  isKept: boolean;
}

export interface IssueSummary {
  id: number;
  reference: string;
  status: IssueStatus;
  // Says so if a voice message has no text.
  description: string;
  // Null if the citizen sent no voice message.
  voice: Voice | null;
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

export type ReviewState = keyof typeof messages.queue.states;

export interface QueueIssue extends IssueSummary, Support {
  flags: Flag[];
  reviewState: ReviewState;
}

export interface Question {
  id: number;
  question: string;
  createdAt: string;
  answer: string | null;
  answeredAt: string | null;
  // The time to answer is over. Nothing happens by itself.
  isUnanswered?: boolean;
  photo: { photoUrl: string } | null;
}

export interface NearbyReport extends IssueSummary {
  distanceM: number;
  // Null if the descriptions were not compared.
  textSimilarity: number | null;
  isPhotoSimilar: boolean;
}

export interface Recurrence {
  issueId: number;
  reference: string;
  resolvedAt: string;
  contractor: string;
  distanceM: number;
  // All approved repairs within the radius, also of other potholes.
  repairCount: number;
  radiusM: number;
  // Why the repair came back, if an Officer has recorded it.
  cause: {
    cause: Cause;
    reason: string;
    recordedBy: string;
    recordedAt: string;
  } | null;
}

export interface AiRisk {
  level: keyof typeof messages.photoCheck.levels;
  count: number;
  size: number;
  confidence: number;
}

export type AiCheck =
  | { state: "PENDING" | "FAILED" }
  | {
      state: "DONE";
      reason: keyof typeof messages.photoCheck.reasons;
      confidence: number;
      model: { name: string; version: string };
      // When the citizen chose "Submit anyway".
      confirmedAt: string | null;
      risk: AiRisk | null;
    };

export interface ReviewIssue extends IssueSummary, Support {
  recording:
    | (Voice & {
        // What the service wrote, before an Officer corrected it.
        originalText: string | null;
        checkedBy: string | null;
        checkedAt: string | null;
        deletedAt: string | null;
      })
    | null;
  flags: Flag[];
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
  infoRequests: Question[];
  siteChecks: SiteCheck[];
  // What the citizen added after a rejection, and what an Admin decided.
  rejectionDetails: {
    id: number;
    details: string;
    sentAt: string;
    decision: "UNDONE" | "KEPT" | null;
    decisionReason: string | null;
    photo: { photoUrl: string } | null;
  }[];
  aiCheck: AiCheck;
  // Photos that the citizen has replaced with a new one.
  earlierPhotos: { id: number; photoUrl: string; receivedAt: string }[];
  recurrence: Recurrence | null;
  possibleDuplicates: NearbyReport[];
  otherNearby: NearbyReport[];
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

export const requestSiteCheck = (
  id: number,
  reason: CheckReason,
  note: string,
) => act(id, "site-check", { reason, note });

export const recordRecurrenceCause = (
  id: number,
  cause: Cause,
  reason: string,
) => act(id, "recurrence-cause", { cause, reason });

export const checkDescription = (id: number, description: string) =>
  act(id, "description", { description });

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
