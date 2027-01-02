import type { IssueStatus, Priority } from "@sadaksetu/tokens";
import { File } from "expo-file-system";
import type { PhoneLocation, ReportPhoto } from "../report/draft";
import { saveCopy } from "../lib/savedCopy";
import { callApi } from "./client";
import type { NotFixedReason } from "./feedback";

export interface EvidencePhoto {
  id: number;
  capturedAt: string;
  photoUrl: string;
  thumbnailUrl: string;
}

export interface ProgressUpdate {
  id: number;
  workDate: string;
  note: string | null;
  receivedAt: string;
  photos: EvidencePhoto[];
}

export interface Submission extends ProgressUpdate {
  state: "SUBMITTED" | "APPROVED" | "REJECTED";
  decidedAt: string | null;
  decisionReason: string | null;
  // Sent back to be finished, with the site photos of the Officer.
  isPartlyRepaired: boolean;
  sitePhotos: EvidencePhoto[];
}

export interface DeadlineEvent {
  type: "STARTED" | "PAUSED" | "RESUMED" | "EXTENDED" | "SHORTENED";
  at: string;
  deadline: string;
  reason: string | null;
}

// Why SMKC reopened the issue after an earlier repair.
export interface Reopening {
  reason: string;
  // What citizens say, without who said it.
  answers: {
    reason: NotFixedReason;
    sentAt: string;
    photos: EvidencePhoto[];
  }[];
}

export interface Job {
  issueId: number;
  // Changes when the issue is reopened or given to someone else.
  jobId: number;
  reference: string;
  status: IssueStatus;
  priority: Priority;
  priorityName: string;
  description: string;
  reportedAt: string;
  latitude: number;
  longitude: number;
  photoUrl: string;
  thumbnailUrl: string;
  instructions: string | null;
  reopening: Reopening | null;
  startedAt: string | null;
  deadline: string;
  // Working days after today.
  remainingDays: number;
  isPaused: boolean;
  isOverdue: boolean;
  events: DeadlineEvent[];
  isMultiDay: boolean;
  hasPhotoToday: boolean;
  progressUpdates: ProgressUpdate[];
  submissions: Submission[];
}

export interface JobDetails {
  job: Job;
  maxRepairPhotos: number;
}

export interface Evidence {
  // Made once per form, so that a retry never saves the photos twice.
  clientRequestId: string;
  photos: ReportPhoto[];
  note: string;
  phoneLocation: PhoneLocation;
}

export async function findMyJobs(): Promise<Job[]> {
  const { jobs, maxRepairPhotos } = await callApi<{
    jobs: Job[];
    maxRepairPhotos: number;
  }>("/contractor/jobs");
  // So that each job also opens without signal.
  await Promise.all(
    jobs.map((job) => saveCopy(`job-${job.issueId}`, { job, maxRepairPhotos })),
  );
  return jobs;
}

export function findJob(id: string): Promise<JobDetails> {
  return callApi(`/contractor/jobs/${id}`);
}

interface OfJob {
  issueId: number;
  jobId: number;
}

export async function startWork({
  issueId,
  jobId,
  startedAt,
}: OfJob & { startedAt: string }): Promise<void> {
  await callApi(`/contractor/jobs/${issueId}/start`, {
    method: "POST",
    json: { jobId, startedAt, deviceTime: new Date().toISOString() },
  });
}

export async function sendProgress(
  { issueId, jobId }: OfJob,
  evidence: Evidence,
): Promise<void> {
  await callApi(`/contractor/jobs/${issueId}/progress`, {
    method: "POST",
    form: evidenceForm(evidence, "photo", { job_id: jobId }),
  });
}

export async function sendRepair(
  { issueId, jobId }: OfJob,
  evidence: Evidence,
): Promise<void> {
  await callApi(`/contractor/jobs/${issueId}/submissions`, {
    method: "POST",
    form: evidenceForm(evidence, "photos", { job_id: jobId }),
  });
}

export function evidenceForm(
  evidence: Evidence,
  photoField: string,
  about: Record<string, number | null> = {},
): FormData {
  const { phoneLocation } = evidence;
  const form = new FormData();
  for (const [name, id] of Object.entries(about)) {
    if (id !== null) {
      form.append(name, String(id));
    }
  }
  form.append("client_request_id", evidence.clientRequestId);
  if (evidence.note.trim()) {
    form.append("note", evidence.note.trim());
  }
  form.append("device_time", new Date().toISOString());
  if (phoneLocation.state === "found") {
    form.append("device_lat", String(phoneLocation.latitude));
    form.append("device_lng", String(phoneLocation.longitude));
    if (phoneLocation.accuracyM !== null) {
      form.append("device_accuracy_m", String(phoneLocation.accuracyM));
    }
  }
  for (const { uri, capturedAt } of evidence.photos) {
    form.append("captured_at", capturedAt);
    form.append(photoField, new File(uri));
  }
  return form;
}
