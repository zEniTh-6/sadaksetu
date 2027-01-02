import type { RepairPhoto } from "./repairs";

export type CheckReason =
  "SUSPICIOUS" | "PHOTO_UNSURE" | "HIGH_RISK" | "LARGE_JOB" | "OTHER";
export type ProblemSize = "SMALL" | "MEDIUM" | "LARGE";

export interface CheckVisit {
  id: number;
  officer: string;
  // Null until the finding is saved.
  finding: "CONFIRMED" | "NOT_FOUND" | null;
  size: ProblemSize | null;
  notes: string | null;
  isFarAway: boolean;
  isLocationMissing: boolean;
  startedAt: string;
  finishedAt: string | null;
  photos: RepairPhoto[];
}

export interface SiteCheck {
  siteCheckId: number;
  reason: string;
  note: string | null;
  requestedBy: string;
  requestedAt: string;
  state: "OPEN" | "FINISHED" | "CANCELLED";
  cancelReason: string | null;
  visits: CheckVisit[];
}

// The visit that ended the check.
export const resultOf = (check: SiteCheck | undefined) =>
  check?.visits.find(({ finding }) => finding !== null);
