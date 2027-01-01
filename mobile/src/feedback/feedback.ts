import type { Answer, Feedback, NotFixedReason, Reply } from "../api/feedback";
import { formatDateTime } from "../lib/dates";
import type { PhoneLocation, ReportPhoto } from "../report/draft";

export const REASONS: Record<NotFixedReason, string> = {
  STILL_THERE: "Pothole still there",
  BROKE_AGAIN: "Repair broke again",
  WRONG_PLACE: "Wrong place",
};

const SEND_NEW_REPORT = "If the pothole comes back, you can send a new report.";

export interface AnswerDraft {
  answer?: Answer;
  reason?: NotFixedReason;
  photo?: ReportPhoto;
  // Searched for when the photo was taken.
  phoneLocation?: Promise<PhoneLocation>;
}

export type DraftErrors = Partial<Record<"answer" | "reason", string>>;

export function checkDraft({ answer, reason }: AnswerDraft): DraftErrors {
  if (!answer) {
    return { answer: "Choose one of the two answers" };
  }
  return answer === "NOT_FIXED" && !reason
    ? { reason: "Choose what is wrong" }
    : {};
}

export function ownAnswerText({
  answer,
}: Pick<Feedback, "answer">): string | undefined {
  if (!answer) {
    return undefined;
  }
  if (answer.answer === "NO_RESPONSE") {
    return "You gave no answer.";
  }
  const text =
    answer.answer === "YES_FIXED"
      ? "Yes, fixed"
      : `Not fixed: ${REASONS[answer.reason!]}`;
  const photo = answer.hasPhoto ? ", with a photo" : "";
  return `${text}${photo}. Sent ${formatDateTime(answer.sentAt)}.`;
}

// What the person should know before another "not fixed".
export function nextDisputeText({
  hasOpenDispute,
  nextDispute,
}: Pick<Feedback, "hasOpenDispute" | "nextDispute">): string | undefined {
  if (hasOpenDispute || nextDispute === "ALWAYS") {
    return undefined;
  }
  return nextDispute === "IF_CHANGED"
    ? "SMKC has already answered you. To have it looked at again, choose another reason or add a new photo."
    : `SMKC has answered you twice. A new answer is saved and shown to SMKC, but it is not looked at again. ${SEND_NEW_REPORT}`;
}

export function replyText({ type, reason }: Reply): {
  title: string;
  message: string;
} {
  switch (type) {
    case "REINSPECTION":
      return {
        title: "SMKC checks the repair again on site",
        message: reason,
      };
    case "DISMISSED":
      return {
        title: "SMKC keeps this as resolved",
        message: `${reason}\n\n${SEND_NEW_REPORT}`,
      };
    case "REOPENED":
      return {
        title: "SMKC reopened this. It will be repaired again.",
        message: reason,
      };
  }
}
