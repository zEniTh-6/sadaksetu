import type { IssueStatus } from "@sadaksetu/tokens";
import { callApi } from "./client";
import type { IssueSummary } from "./issues";
import { evidenceForm, type Evidence } from "./jobs";
import type { RepairPhoto } from "./visits";

export type CheckFinding = "CONFIRMED" | "NOT_FOUND";
export type ProblemSize = "SMALL" | "MEDIUM" | "LARGE";

export interface SiteCheckToMake {
  // Of the report.
  id: number;
  siteCheckId: number;
  reference: string;
  status: IssueStatus;
  description: string;
  voice: IssueSummary["voice"];
  latitude: number;
  longitude: number;
  photoUrl: string;
  thumbnailUrl: string;
  createdAt: string;
  // Why an Officer asks for it, and what to look at.
  reason: string;
  note: string | null;
  requestedAt: string;
  isHighRisk: boolean;
  hasOwnVisit: boolean;
  isWaitingLong: boolean;
  // When another Officer started a visit today that has no finding yet.
  otherStartedAt: string | null;
}

export interface CheckVisit {
  id: number;
  officer: string;
  isOwn: boolean;
  finding: CheckFinding | null;
  size: ProblemSize | null;
  notes: string | null;
  isFarAway: boolean;
  isLocationMissing: boolean;
  photos: RepairPhoto[];
}

export interface SiteCheck extends Omit<
  SiteCheckToMake,
  "isHighRisk" | "hasOwnVisit" | "isWaitingLong" | "otherStartedAt"
> {
  state: "OPEN" | "FINISHED" | "CANCELLED";
  cancelReason: string | null;
  maxSitePhotos: number;
  // Where the citizen's phone was, if it is known.
  reporterPhone: {
    latitude: number;
    longitude: number;
    accuracyM: number | null;
    distanceM: number;
  } | null;
  visits: CheckVisit[];
}

export interface NewCheckFinding {
  finding: CheckFinding;
  size?: ProblemSize;
  notes: string;
}

export async function findSiteChecks(): Promise<SiteCheckToMake[]> {
  const { siteChecks } = await callApi<{ siteChecks: SiteCheckToMake[] }>(
    "/officer/site-checks",
  );
  return siteChecks;
}

export async function findSiteCheck(id: string): Promise<SiteCheck> {
  const { siteCheck } = await callApi<{ siteCheck: SiteCheck }>(
    `/officer/site-checks/${id}`,
  );
  return siteCheck;
}

export async function sendCheckPhoto(
  id: number,
  evidence: Evidence,
): Promise<void> {
  await callApi(`/officer/site-checks/${id}/photos`, {
    method: "POST",
    form: evidenceForm(evidence, "photo"),
  });
}

export async function saveCheck(
  id: number,
  finding: NewCheckFinding,
  clientRequestId: string,
): Promise<void> {
  await callApi(`/officer/site-checks/${id}/finding`, {
    method: "POST",
    json: { ...finding, clientRequestId },
  });
}
