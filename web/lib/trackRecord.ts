import type { messages } from "@/messages";
import { getJson, postJson } from "./api";
import type { User } from "./user";

export type Cause = keyof typeof messages.trackRecord.causes;

interface Counted {
  // False with too few cases to say something.
  isEnough: boolean;
  total: number;
}

export interface Figures {
  onTime: Counted & { onTime: number; afterExtension: number };
  sentBack: Counted & {
    jobs: number;
    notRepaired: number;
    partlyRepaired: number;
  };
  held: Counted & {
    held: number;
    otherCause: number;
    unknownCause: number;
    tooEarly: number;
  };
  disputes: Counted & {
    poorRepair: number;
    otherCause: number;
    unknownCause: number;
  };
  openJobs: { total: number; overdue: number };
  takenAwayLate: number;
}

export interface RepairReturn {
  type: "RECURRENCE" | "DISPUTE";
  // The new report, or the dispute.
  aboutId: number;
  newReference: string | null;
  at: string;
  cause: Cause | null;
  reason: string | null;
}

interface JobOfRecord {
  issueId: number;
  reference: string;
  deadline: string;
}

export interface ApprovedJob extends JobOfRecord {
  approvedAt: string;
  completedAt: string;
  isOnTime: boolean;
  isExtended: boolean;
  rejections: { isPartlyRepaired: boolean; reason: string; at: string }[];
  outcome: keyof typeof messages.trackRecord.outcomes;
  returns: RepairReturn[];
}

export interface TrackRecord {
  contractor: { id: number; companyName: string };
  months: number;
  minCases: number;
  recurrenceDays: number;
  figures: Figures;
  approved: ApprovedJob[];
  open: (JobOfRecord & { isOverdue: boolean })[];
  takenAwayLate: (JobOfRecord & { endedAt: string; reason: string })[];
}

export async function getTrackRecord(
  id: number,
  role: User["role"],
): Promise<TrackRecord> {
  const { record } = await getJson<{ record: TrackRecord }>(
    `/${role === "ADMIN" ? "admin" : "officer"}/contractors/${id}/record`,
  );
  return record;
}

export const correctCause = (
  { type, aboutId }: RepairReturn,
  cause: Cause,
  reason: string,
) =>
  postJson(`/admin/causes/${type.toLowerCase()}/${aboutId}`, { cause, reason });
