import { getJson } from "./api";
import type { IssueSummary } from "./issues";

export interface OverdueJob extends IssueSummary {
  priorityName: string;
  contractor: string;
  // Who assigned the job.
  officer: { fullName: string; isActive: boolean };
  deadline: string;
  isPaused: boolean;
  isOverdue: boolean;
  remainingDays: number;
  isStartedLate: boolean;
  startedAt: string | null;
}

export async function getOverdueJobs(): Promise<OverdueJob[]> {
  return (await getJson<{ jobs: OverdueJob[] }>("/admin/overdue-jobs")).jobs;
}
