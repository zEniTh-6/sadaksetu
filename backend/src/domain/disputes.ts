import { HttpError } from "../errors";

export const ANSWERS = ["YES_FIXED", "NOT_FIXED"] as const;
export type Answer = (typeof ANSWERS)[number];

export const NOT_FIXED_REASONS = {
  STILL_THERE: "Pothole still there",
  BROKE_AGAIN: "Repair broke again",
  WRONG_PLACE: "Wrong place",
};
export type NotFixedReason = keyof typeof NOT_FIXED_REASONS;

export type DisputeDecision =
  "SAME_CONTRACTOR" | "NEW_ASSIGNMENT" | "DISMISSED";

export interface AnswerFacts {
  // Silence is never an answer, and never counts as "fixed".
  answer: Answer | "NO_RESPONSE";
  reason: NotFixedReason | null;
  disputeId: number | null;
}

// What the next "not fixed" of a person does when no dispute is open:
// ALWAYS opens one, IF_CHANGED needs another reason or a new photo, and NEVER
// only saves the answer.
export type DisputeChance = "ALWAYS" | "IF_CHANGED" | "NEVER";

// The answers of one person in this round, and the disputes that an Admin
// dismissed in it.
function dismissedAnswers<Facts extends AnswerFacts>(
  answers: Facts[],
  dismissedIds: number[],
): Facts[] {
  return answers.filter(
    ({ answer, disputeId }) =>
      answer === "NOT_FIXED" &&
      disputeId !== null &&
      dismissedIds.includes(disputeId),
  );
}

export function readDisputeChance(
  answers: AnswerFacts[],
  dismissedIds: number[],
): DisputeChance {
  const dismissed = dismissedAnswers(answers, dismissedIds);
  const count = new Set(dismissed.map(({ disputeId }) => disputeId)).size;
  if (count === 0) {
    return "ALWAYS";
  }
  return count === 1 ? "IF_CHANGED" : "NEVER";
}

export function opensDispute(
  reason: NotFixedReason,
  hasPhoto: boolean,
  answers: AnswerFacts[],
  dismissedIds: number[],
): boolean {
  const chance = readDisputeChance(answers, dismissedIds);
  if (chance !== "IF_CHANGED") {
    return chance === "ALWAYS";
  }
  const last = dismissedAnswers(answers, dismissedIds).at(-1)!;
  return hasPhoto || last.reason !== reason;
}

export interface ReinspectionFacts {
  askedAt: Date;
  finishedAt: Date | null;
  cancelledAt: Date | null;
}

export function isPending({
  finishedAt,
  cancelledAt,
}: ReinspectionFacts): boolean {
  return !finishedAt && !cancelledAt;
}

export function readDisputeWaiting(
  openedAt: Date,
  reinspections: ReinspectionFacts[],
): { waitingFor: "VISIT" | "DECISION"; waitingSince: Date } {
  const pending = reinspections.find(isPending);
  if (pending) {
    return { waitingFor: "VISIT", waitingSince: pending.askedAt };
  }
  const finished = reinspections.flatMap(({ finishedAt }) => finishedAt ?? []);
  return {
    waitingFor: "DECISION",
    waitingSince: [openedAt, ...finished].reduce((a, b) => (a > b ? a : b)),
  };
}

// What the page showed when the Admin decided.
export interface SeenDispute {
  answerId: number;
  visitId: number | null;
}

export function checkSeen(seen: SeenDispute, latest: SeenDispute): void {
  if (seen.visitId !== latest.visitId) {
    throw new HttpError(
      409,
      "There is a newer finding for this dispute. Load it again before you decide.",
    );
  }
  if (seen.answerId !== latest.answerId) {
    throw new HttpError(
      409,
      "There is a newer answer from a citizen. Load the dispute again before you decide.",
    );
  }
}
