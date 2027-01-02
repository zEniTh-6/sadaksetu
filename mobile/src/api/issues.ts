import type { ClosureType, IssueStatus } from "@sadaksetu/tokens";
import { File } from "expo-file-system";
import type { PhoneLocation, ReadyReport, ReportPhoto } from "../report/draft";
import { callApi } from "./client";
import { evidenceForm, type Evidence } from "./jobs";

export interface StatusChange {
  status: IssueStatus;
  reason: string | null;
  changedAt: string;
}

export interface IssueSummary {
  id: number;
  reference: string;
  status: IssueStatus;
  isBeingChecked: boolean;
  description: string;
  // Where the description comes from, if there was a voice message.
  voice: {
    textState:
      "CITIZEN" | "WAITING" | "UNCHECKED" | "NOT_TRANSCRIBED" | "OFFICER";
  } | null;
  supportCount: number;
  closure: { type: ClosureType; reason: string; closedAt: string } | null;
  photoUrl: string;
  thumbnailUrl: string;
  createdAt: string;
  lastUpdateAt: string;
}

export interface Issue extends IssueSummary {
  timeline: StatusChange[];
  isPhotoBeingChecked: boolean;
  isSiteCheckPlanned: boolean;
  questions: {
    id: number;
    question: string;
    askedAt: string;
    answer: string | null;
    answerUntil: string;
    canAnswer: boolean;
  }[];
  // Null unless the report is rejected.
  rejection: {
    addUntil: string;
    canAdd: boolean;
    detail: {
      details: string;
      sentAt: string;
      // Why SMKC keeps the rejection.
      decisionReason: string | null;
    } | null;
  } | null;
  // Asks the reporter about the photo, until an Officer has reviewed it.
  photoDoubt: {
    reason: "PERSON" | "SCREEN" | "INDOOR" | "DOCUMENT" | "OBJECT";
    isConfirmed: boolean;
  } | null;
}

export interface NearbyIssue {
  id: number;
  distanceM: number;
  latitude: number;
  longitude: number;
  status: IssueStatus;
  isOwn: boolean;
  // null if no photo of it may be shown.
  photoUrl: string | null;
  createdAt: string;
}

export async function findMyIssues(): Promise<IssueSummary[]> {
  const { issues } = await callApi<{ issues: IssueSummary[] }>("/issues/mine");
  return issues;
}

export async function findIssue(id: string): Promise<Issue> {
  const { issue } = await callApi<{ issue: Issue }>(`/issues/${id}`);
  return issue;
}

export async function findNearbyIssues(pin: {
  latitude: number;
  longitude: number;
}): Promise<NearbyIssue[]> {
  const { issues } = await callApi<{ issues: NearbyIssue[] }>(
    `/issues/nearby?lat=${pin.latitude}&lng=${pin.longitude}`,
  );
  return issues;
}

export async function supportIssue(id: number): Promise<void> {
  await callApi(`/issues/${id}/support`, { method: "POST" });
}

export async function sendReport(report: ReadyReport): Promise<Issue> {
  const { issue } = await callApi<{ issue: Issue }>("/issues", {
    method: "POST",
    form: reportForm(report),
  });
  return issue;
}

export async function keepPhoto(id: number): Promise<void> {
  await callApi(`/issues/${id}/keep-photo`, { method: "POST" });
}

export async function sendNewPhoto(
  id: string,
  evidence: Evidence,
): Promise<void> {
  await callApi(`/issues/${id}/photo`, {
    method: "POST",
    form: evidenceForm(evidence, "photo"),
  });
}

function reportForm(report: ReadyReport): FormData {
  const { phoneLocation } = report;
  const form = new FormData();
  form.append("client_request_id", report.clientRequestId);
  if (report.description.trim()) {
    form.append("description", report.description.trim());
  }
  if (report.recording) {
    form.append("voice_language", report.recording.language);
    form.append("recording", new File(report.recording.uri));
  }
  form.append("lat", String(report.pin.latitude));
  form.append("lng", String(report.pin.longitude));
  form.append("captured_at", report.photo.capturedAt);
  form.append("device_time", new Date().toISOString());
  if (phoneLocation.state === "found") {
    form.append("device_lat", String(phoneLocation.latitude));
    form.append("device_lng", String(phoneLocation.longitude));
    if (phoneLocation.accuracyM !== null) {
      form.append("device_accuracy_m", String(phoneLocation.accuracyM));
    }
  }
  // Expo's fetch cannot send the { uri, name, type } objects of React Native.
  form.append("photo", new File(report.photo.uri));
  return form;
}

// An open issue near a place, without anything about the people.
export interface PlaceNearby {
  id: number;
  latitude: number;
  longitude: number;
  status: IssueStatus;
  isOwn: boolean;
  createdAt: string;
}

export interface PlacesNearby {
  issues: PlaceNearby[];
  // How near an issue has to be to be the same problem.
  radiusM: number;
}

export function findPlacesNearby(pin: {
  latitude: number;
  longitude: number;
}): Promise<PlacesNearby> {
  return callApi(`/issues/around?lat=${pin.latitude}&lng=${pin.longitude}`);
}

export interface VoiceSettings {
  maxSeconds: number;
  // After this, the report goes on without the text.
  waitSeconds: number;
}

export interface City {
  outline: [longitude: number, latitude: number][];
  marginM: number;
  // Missing when SMKC has switched voice off.
  voice?: VoiceSettings | null;
}

export const findCity = () => callApi<City>("/city");

export type WithdrawReason =
  "WRONG_PLACE" | "SENT_BY_MISTAKE" | "ALREADY_FIXED" | "OTHER";

export async function withdrawReport(
  id: number,
  reason: WithdrawReason,
  details: string,
): Promise<void> {
  await callApi(`/issues/${id}/withdraw`, {
    method: "POST",
    json: { reason, details },
  });
}

export interface NewDetails {
  clientRequestId: string;
  // The id of the question that this answers.
  question?: string;
  details: string;
  photo?: ReportPhoto;
  phoneLocation: PhoneLocation;
}

export async function addDetails(
  id: string,
  { question, details, photo, ...rest }: NewDetails,
): Promise<void> {
  const form = evidenceForm(
    { ...rest, photos: photo ? [photo] : [], note: "" },
    "photo",
    { info_request_id: question ? Number(question) : null },
  );
  form.append("details", details.trim());
  await callApi(`/issues/${id}/details`, { method: "POST", form });
}
