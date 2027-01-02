import { getJson } from "./api";
import type { IssueSummary } from "./issues";
import type { LateArrival } from "./repairs";

export type JobListName =
  | "OPEN"
  | "NOT_STARTED"
  | "OVERDUE"
  | "OVERDUE_PAUSED"
  | "SUBMITTED"
  | "NO_OFFICER";

export type IssueListName =
  | "REPORTED"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED"
  | "TO_PRIORITISE"
  | "TO_ASSIGN"
  | "WAITING_VISIT"
  | "WAITING_RECHECK";

export type JobCounts = Record<JobListName, number>;

export interface Queue {
  count: number;
  // Since when the oldest one waits.
  oldest: string | null;
}

export interface Workload {
  id: number;
  isActive: boolean;
  jobs: JobCounts;
}

export interface Overview {
  statuses: Record<
    "REPORTED" | "ACKNOWLEDGED" | "IN_PROGRESS" | "RESOLVED" | "CLOSED",
    number
  >;
  queues: Record<
    | "REPORTED"
    | "TO_PRIORITISE"
    | "TO_ASSIGN"
    | "WAITING_VISIT"
    | "WAITING_RECHECK",
    Queue
  >;
  decisions: Queue;
  disputes: Queue;
  jobs: JobCounts;
  officers: (Workload & { fullName: string })[];
  contractors: (Workload & { companyName: string })[];
}

export interface ListedIssue extends IssueSummary {
  priorityName: string | null;
  since: string;
}

export interface OpenJob extends IssueSummary {
  jobId: number;
  priorityName: string;
  contractor: { id: number; companyName: string };
  officer: { id: number; fullName: string; isActive: boolean };
  deadline: string;
  remainingDays: number;
  isPaused: boolean;
  isOverdue: boolean;
  isStartedLate: boolean;
  startedAt: string | null;
  phoneStartedAt: string | null;
  // Of a repair that waits for SMKC.
  lateArrival: LateArrival | null;
  escalatedAt: string | null;
}

export interface JobFilter {
  list: JobListName;
  officer?: number;
  contractor?: number;
}

export function getOverview(): Promise<Overview> {
  return getJson("/admin/overview");
}

export function getIssueList(list: IssueListName, page: number) {
  return getJson<{
    issues: ListedIssue[];
    total: number;
    page: number;
    pageSize: number;
  }>(`/admin/issues?list=${list}&page=${page}`);
}

export async function getJobList(filter: JobFilter): Promise<OpenJob[]> {
  const { jobs } = await getJson<{ jobs: OpenJob[] }>(
    `/admin/jobs?${jobQuery(filter)}`,
  );
  return jobs;
}

export function jobQuery({ list, officer, contractor }: JobFilter): string {
  return new URLSearchParams({
    list,
    ...(officer && { officer: String(officer) }),
    ...(contractor && { contractor: String(contractor) }),
  }).toString();
}
