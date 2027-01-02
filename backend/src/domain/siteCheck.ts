export const CHECK_REASONS = [
  "SUSPICIOUS",
  "PHOTO_UNSURE",
  "HIGH_RISK",
  "LARGE_JOB",
  "OTHER",
] as const;
export type CheckReason = (typeof CHECK_REASONS)[number];

export const CHECK_REASON_NAMES: Record<CheckReason, string> = {
  SUSPICIOUS: "The report looks suspicious",
  PHOTO_UNSURE: "The photo check is unsure",
  HIGH_RISK: "High risk, but the photo is poor",
  LARGE_JOB: "The job looks large",
  OTHER: "Another reason",
};

export const CHECK_FINDINGS = ["CONFIRMED", "NOT_FOUND"] as const;
export type CheckFinding = (typeof CHECK_FINDINGS)[number];

export const CHECK_FINDING_NAMES: Record<CheckFinding, string> = {
  CONFIRMED: "Confirmed",
  NOT_FOUND: "Not found",
};

// Across: under 30 cm, up to 1 m, and more. Proposed, SMKC to confirm.
export const PROBLEM_SIZES = ["SMALL", "MEDIUM", "LARGE"] as const;
export type ProblemSize = (typeof PROBLEM_SIZES)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

export function detailsUntil(since: Date, windowDays: number): Date {
  return new Date(since.getTime() + windowDays * DAY_MS);
}

export interface QuestionFacts {
  askedAt: Date;
  answeredAt: Date | null;
}

export interface CheckFacts {
  finishedAt: Date | null;
  cancelledAt: Date | null;
}

export type ReviewState =
  | "NEW"
  | "CHECK_WAITING"
  | "CHECK_DONE"
  | "ANSWER_WAITING"
  | "ANSWERED"
  | "NO_ANSWER";

// What an Officer who opens the queue has to know about a report. Nothing
// happens by itself when a question is not answered.
export function readReviewState(
  checks: CheckFacts[],
  questions: QuestionFacts[],
  windowDays: number,
  now: Date,
): ReviewState {
  if (checks.some((check) => !check.finishedAt && !check.cancelledAt)) {
    return "CHECK_WAITING";
  }
  const latest = (times: (Date | null)[]) =>
    Math.max(0, ...times.map((time) => time?.getTime() ?? 0));
  const checkedAt = latest(checks.map(({ finishedAt }) => finishedAt));
  const question = questions.at(-1);
  if (
    !question ||
    checkedAt > latest([question.answeredAt, question.askedAt])
  ) {
    return checkedAt > 0 ? "CHECK_DONE" : "NEW";
  }
  if (question.answeredAt) {
    return "ANSWERED";
  }
  return now < detailsUntil(question.askedAt, windowDays)
    ? "ANSWER_WAITING"
    : "NO_ANSWER";
}
