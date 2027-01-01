import type { ReportPhoto, PhoneLocation } from "../report/draft";
import { callApi } from "./client";
import { evidenceForm } from "./jobs";

export type Answer = "YES_FIXED" | "NOT_FIXED";
export type NotFixedReason = "STILL_THERE" | "BROKE_AGAIN" | "WRONG_PLACE";

export interface Reply {
  type: "REINSPECTION" | "DISMISSED" | "REOPENED";
  reason: string;
  sentAt: string;
}

export interface Feedback {
  issueId: number;
  reference: string;
  reportedAt: string;
  verifiedAt: string;
  answerUntil: string | null;
  canAnswer: boolean;
  // Null for a photo that may not be shown.
  photos: { before: string | null; after: string | null };
  answer: {
    answer: Answer | "NO_RESPONSE";
    reason: NotFixedReason | null;
    sentAt: string;
    hasPhoto: boolean;
  } | null;
  hasOpenDispute: boolean;
  // What another "not fixed" does after SMKC has answered one.
  nextDispute: "ALWAYS" | "IF_CHANGED" | "NEVER";
  replies: Reply[];
}

export interface NewAnswer {
  clientRequestId: string;
  answer: Answer;
  reason?: NotFixedReason;
  photo?: ReportPhoto;
  phoneLocation: PhoneLocation;
}

export async function findFeedback(issueId: string): Promise<Feedback> {
  const { feedback } = await callApi<{ feedback: Feedback }>(
    `/issues/${issueId}/feedback`,
  );
  return feedback;
}

export async function sendFeedback(
  issueId: number,
  { answer, reason, photo, ...rest }: NewAnswer,
): Promise<void> {
  const form = evidenceForm(
    { ...rest, photos: photo ? [photo] : [], note: "" },
    "photo",
  );
  form.append("answer", answer);
  if (reason) {
    form.append("reason", reason);
  }
  await callApi(`/issues/${issueId}/feedback`, { method: "POST", form });
}
