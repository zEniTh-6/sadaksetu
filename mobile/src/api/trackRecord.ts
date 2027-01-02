import { callApi } from "./client";

export type Cause =
  | "POOR_REPAIR"
  | "UTILITY_WORK"
  | "DRAINAGE"
  | "HEAVY_TRAFFIC"
  | "DIFFERENT_POTHOLE"
  | "NOT_KNOWN";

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
  cause: Cause | null;
  reason: string | null;
}

export interface ApprovedJob {
  reference: string;
  approvedAt: string;
  deadline: string;
  isOnTime: boolean;
  isExtended: boolean;
  rejections: { isPartlyRepaired: boolean; reason: string; at: string }[];
  outcome: "HELD" | "POOR" | "OTHER" | "UNKNOWN" | "EARLY";
  returns: RepairReturn[];
}

export interface TrackRecord {
  months: number;
  minCases: number;
  recurrenceDays: number;
  figures: Figures;
  approved: ApprovedJob[];
  open: { reference: string; deadline: string; isOverdue: boolean }[];
  takenAwayLate: {
    reference: string;
    deadline: string;
    endedAt: string;
    reason: string;
  }[];
}

export async function getMyRecord(): Promise<TrackRecord> {
  const { record } = await callApi<{ record: TrackRecord }>(
    "/contractor/record",
  );
  return record;
}
