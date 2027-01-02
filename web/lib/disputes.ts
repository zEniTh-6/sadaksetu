import { getJson, postJson } from "./api";
import type { IssueSummary } from "./issues";
import type { RepairDetails, RepairPhoto, Visit } from "./repairs";
import type { Cause } from "./trackRecord";

export type DisputeDecision =
  "SAME_CONTRACTOR" | "NEW_ASSIGNMENT" | "DISMISSED";
export type Answer = "YES_FIXED" | "NOT_FIXED" | "NO_RESPONSE";
export type NotFixedReason = "STILL_THERE" | "BROKE_AGAIN" | "WRONG_PLACE";

export interface AnswerCounts {
  fixed: number;
  notFixed: number;
  noResponse: number;
  notYet: number;
}

export interface DisputeWaiting {
  waitingFor: "VISIT" | "DECISION";
  waitingSince: string;
}

interface DisputeSummary extends IssueSummary {
  openedAt: string;
  counts: AnswerCounts;
}

export type OpenDispute = DisputeSummary & DisputeWaiting;

export interface DecidedDispute extends DisputeSummary {
  decision: DisputeDecision;
  decidedAt: string;
  // Somebody said "not fixed" after the decision.
  hasLaterAnswer: boolean;
}

export interface DecidedPage {
  disputes: DecidedDispute[];
  page: number;
  pageSize: number;
  total: number;
}

export interface CitizenAnswer {
  id: number;
  answer: Answer;
  reason: NotFixedReason | null;
  sentAt: string;
  photo: (RepairPhoto & { isFarAway: boolean }) | null;
}

export interface AskedPerson {
  fullName: string;
  isReporter: boolean;
  answers: CitizenAnswer[];
}

export interface Reinspection {
  id: number;
  reason: string;
  askedAt: string;
  cancelledAt: string | null;
  visits: Visit[];
}

export interface PastDispute {
  id: number;
  openedAt: string;
  decision: DisputeDecision | null;
  reason: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  reinspections: Reinspection[];
}

export interface DisputeDetails extends RepairDetails {
  dispute: {
    id: number;
    openedAt: string;
    isOwnApproval: boolean;
    answerUntil: string | null;
    latest: { answerId: number; visitId: number | null };
    // Null when it is decided.
    waiting: DisputeWaiting | null;
    people: AskedPerson[];
    // All disputes of this issue, oldest first.
    decisions: PastDispute[];
  };
}

export async function getOpenDisputes(): Promise<OpenDispute[]> {
  const { disputes } = await getJson<{ disputes: OpenDispute[] }>(
    "/admin/disputes",
  );
  return disputes;
}

export function getDecidedDisputes(page: number): Promise<DecidedPage> {
  return getJson(`/admin/disputes/decided?page=${page}`);
}

export async function getDispute(issueId: number): Promise<DisputeDetails> {
  const { issue } = await getJson<{ issue: DisputeDetails }>(
    `/admin/disputes/${issueId}`,
  );
  return issue;
}

// Sends what the Admin has seen, so that a newer answer or finding is not
// missed.
export async function decideDispute(
  { id, dispute }: DisputeDetails,
  action: "reopen" | "reinspect" | "dismiss",
  reason: string,
  reopening?: {
    decision: Exclude<DisputeDecision, "DISMISSED">;
    cause: Cause;
    causeReason: string;
  },
): Promise<DisputeDetails> {
  const { issue } = await postJson<{ issue: DisputeDetails }>(
    `/admin/disputes/${id}/${action}`,
    { ...dispute.latest, reason, ...reopening },
  );
  return issue;
}

export interface ReinspectionToDo extends IssueSummary {
  reinspectionId: number;
  reason: string;
  waitingSince: string;
}

export async function getReinspections(): Promise<ReinspectionToDo[]> {
  const { reinspections } = await getJson<{
    reinspections: ReinspectionToDo[];
  }>("/officer/reinspections");
  return reinspections;
}
