import type { IssueStatus, Priority } from "@sadaksetu/tokens";
import { callApi } from "./client";
import type { IssueSummary } from "./issues";
import { evidenceForm, type Evidence, type Reopening } from "./jobs";
import type { NewRecheckFinding, RepairPhoto, Visit } from "./visits";

export interface RecheckToMake {
  // Of the issue.
  id: number;
  reinspectionId: number;
  reference: string;
  status: IssueStatus;
  description: string;
  voice: IssueSummary["voice"];
  latitude: number;
  longitude: number;
  photoUrl: string;
  thumbnailUrl: string;
  createdAt: string;
  // Why the Admin asks for it.
  reason: string;
  waitingSince: string;
  priority: Priority;
  priorityName: string;
  hasOwnVisit: boolean;
  isWaitingLong: boolean;
  // When another Officer started a visit today that has no finding yet.
  otherStartedAt: string | null;
}

export interface Recheck extends Omit<
  RecheckToMake,
  | "priority"
  | "priorityName"
  | "hasOwnVisit"
  | "isWaitingLong"
  | "otherStartedAt"
> {
  state: "OPEN" | "FINISHED" | "CANCELLED";
  isOwnVerification: boolean;
  maxSitePhotos: number;
  repairPhotos: RepairPhoto[];
  answers: CitizenAnswer[];
  visits: Visit[];
}

// Without the name of the citizen.
export type CitizenAnswer = Reopening["answers"][number];

export async function findRechecks(): Promise<RecheckToMake[]> {
  const { reinspections } = await callApi<{ reinspections: RecheckToMake[] }>(
    "/officer/reinspections",
  );
  return reinspections;
}

export async function findRecheck(id: string): Promise<Recheck> {
  const { reinspection } = await callApi<{ reinspection: Recheck }>(
    `/officer/reinspections/${id}`,
  );
  return reinspection;
}

export async function sendRecheckPhoto(
  id: number,
  evidence: Evidence,
): Promise<void> {
  await callApi(`/officer/reinspections/${id}/photos`, {
    method: "POST",
    form: evidenceForm(evidence, "photo"),
  });
}

export async function saveRecheck(
  id: number,
  { finding, notes }: NewRecheckFinding,
  clientRequestId: string,
): Promise<void> {
  await callApi(`/officer/reinspections/${id}/finding`, {
    method: "POST",
    json: { finding, notes, clientRequestId },
  });
}
