import type { Issue } from "../api/issues";
import type { VoiceRecording } from "./draft";

export const LANGUAGES: { key: VoiceRecording["language"]; label: string }[] = [
  { key: "mr", label: "मराठी" },
  { key: "hi", label: "हिन्दी" },
  { key: "en", label: "English" },
  { key: "OTHER", label: "Other" },
];

// Said before the first recording. The privacy notice has it too.
export const EXPLANATION = [
  "Your recording is used to write the text of your report. If you do not send the report, SMKC does not keep the recording.",
  "If you send it, Officers and Admins of SMKC can listen to it. Contractors and other citizens cannot. It is deleted when your report is finished.",
  "Please do not say names or phone numbers.",
];

// Goes below what was typed, and never replaces it.
export function withWrittenText(
  description: string,
  text: string,
  maxLength: number,
): string {
  return [description.trimEnd(), text]
    .filter(Boolean)
    .join("\n")
    .slice(0, maxLength);
}

export function voiceNote(
  voice: Issue["voice"],
  reader: "CITIZEN" | "OFFICER",
): string | null {
  switch (voice?.textState) {
    case "WAITING":
      return reader === "CITIZEN"
        ? "SMKC has your recording. The text is added later."
        : "The text is added later. You can listen in the dashboard.";
    case "UNCHECKED":
      return reader === "CITIZEN"
        ? "Written from your recording. Nobody has checked this text yet."
        : "Written from a recording and not checked, so it may be wrong.";
    case "NOT_TRANSCRIBED":
      return reader === "CITIZEN"
        ? "SMKC has your recording. An Officer listens to it."
        : "You can listen in the dashboard.";
    default:
      return null;
  }
}

export const formatSeconds = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
