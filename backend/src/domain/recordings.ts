import type { Issue } from "../db/issues";

// Those with a speech model.
export const SPEECH_LANGUAGES = ["mr", "hi", "en"] as const;
export const VOICE_LANGUAGES = [...SPEECH_LANGUAGES, "OTHER"] as const;
export type SpeechLanguage = (typeof SPEECH_LANGUAGES)[number];
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number];

// Where the description comes from: typed or checked by the citizen, not written
// out yet, written out by the worker, not understood, or checked by an Officer.
export type TextState =
  "CITIZEN" | "WAITING" | "UNCHECKED" | "NOT_TRANSCRIBED" | "OFFICER";

const DAY_MS = 24 * 60 * 60 * 1000;

type Described = Pick<Issue, "description" | "voice">;

// A person has written or read it. Only then it says something about the
// problem for the duplicate check and for the contractor.
export function checkedText({ description, voice }: Described): string | null {
  const isChecked =
    !voice || voice.textState === "CITIZEN" || voice.textState === "OFFICER";
  return isChecked ? description : null;
}

// For the lists and pages, which always show a description.
export function shownText({ description, voice }: Described): string {
  return (
    description ??
    (voice?.textState === "WAITING"
      ? "Voice message, not written out yet"
      : "Voice message, not transcribed")
  );
}

export type RecordingFacts = Pick<
  Issue,
  "status" | "closure" | "feedbackUntil"
> & {
  hasOpenDispute: boolean;
  // Details after a rejection that an Admin has not decided about.
  hasOpenDetails: boolean;
};

// Nobody needs the recording anymore. A linked duplicate follows its main issue.
export function isRecordingDone(
  { status, closure, feedbackUntil, ...open }: RecordingFacts,
  detailWindowDays: number,
  now: Date,
): boolean {
  switch (closure?.type) {
    case "WITHDRAWN":
      return true;
    case "REJECTED":
      return (
        !open.hasOpenDetails &&
        now.getTime() - closure.closedAt.getTime() >= detailWindowDays * DAY_MS
      );
    case "DUPLICATE":
      return false;
    default:
      return (
        status === "RESOLVED" &&
        !open.hasOpenDispute &&
        feedbackUntil !== null &&
        feedbackUntil <= now
      );
  }
}
