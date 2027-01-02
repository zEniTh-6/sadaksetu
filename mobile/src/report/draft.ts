import type { QueuedItem } from "../offline/actions";
import { fileUri } from "../offline/queueFiles";

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type PhoneLocation =
  | { state: "finding" | "denied" | "unavailable" }
  | ({ state: "found"; accuracyM: number | null } & Coordinates);

export interface ReportPhoto {
  uri: string;
  capturedAt: string;
}

// A WAV file on the phone.
export interface VoiceRecording {
  uri: string;
  language: "mr" | "hi" | "en" | "OTHER";
}

export interface ReportDraft {
  // Made once per report, so that a retry never creates a second one.
  clientRequestId: string;
  photo?: ReportPhoto;
  pin?: Coordinates;
  phoneLocation: PhoneLocation;
  // Can be empty if there is a recording.
  description: string;
  recording?: VoiceRecording;
  // The item on the phone that this takes the place of.
  replaces?: string;
}

export type ReadyReport = ReportDraft & {
  photo: ReportPhoto;
  pin: Coordinates;
};

export const MAX_DESCRIPTION = 1000;

export function startDraft(clientRequestId: string): ReportDraft {
  return {
    clientRequestId,
    phoneLocation: { state: "finding" },
    description: "",
  };
}

// A report that the server refused, or that was kept when the person supported
// another one. It gets a new id, because it may change.
export function draftFrom(
  clientRequestId: string,
  item: QueuedItem,
): ReportDraft {
  const { action, photos, recording } = item;
  if (action.type !== "REPORT" && action.type !== "SUPPORT") {
    return startDraft(clientRequestId);
  }
  const [{ name, capturedAt }] = photos;
  return {
    clientRequestId,
    ...action.report,
    photo: { uri: fileUri(item, name), capturedAt },
    recording: recording && {
      uri: fileUri(item, recording.name),
      language: recording.language,
    },
    replaces: item.id,
  };
}

export function isReady(draft: ReportDraft): draft is ReadyReport {
  return Boolean(
    draft.photo && draft.pin && (draft.description.trim() || draft.recording),
  );
}

// The pin starts at the phone, but a pin that the person has placed stays.
export function withPhoneLocation(
  draft: ReportDraft,
  phoneLocation: PhoneLocation,
): ReportDraft {
  if (phoneLocation.state !== "found" || draft.pin) {
    return { ...draft, phoneLocation };
  }
  const { latitude, longitude } = phoneLocation;
  return { ...draft, phoneLocation, pin: { latitude, longitude } };
}

export function phoneLocationText(location: PhoneLocation): string {
  switch (location.state) {
    case "finding":
      return "Finding your phone location. Without signal this can take a minute, and works best outside.";
    case "denied":
      return "Location is not allowed for this app. You can still place the pin yourself.";
    case "unavailable":
      return "Your phone location was not found. Check that Location is on, or place the pin yourself.";
    case "found":
      return location.accuracyM === null
        ? "Your phone location was found"
        : `Your phone location: accurate to ${Math.ceil(location.accuracyM)} m`;
  }
}
