import { getJson, postJson } from "./api";
import type { IssueSummary } from "./issues";
import type { Priority, PriorityNames } from "./priorities";
import type { Figures } from "./trackRecord";

export interface CalendarPeriod {
  id: number;
  name: string;
  type: "HOLIDAY" | "RESTRICTED";
  firstDay: string;
  lastDay: string;
}

export interface DeadlineEvent {
  type: "STARTED" | "PAUSED" | "RESUMED" | "EXTENDED" | "SHORTENED";
  at: string;
  deadline: string;
  reason: string | null;
}

interface JobSummary {
  id: number;
  contractor: { id: number; companyName: string; contactPhone: string | null };
  instructions: string | null;
  assignedAt: string;
  startedAt: string | null;
  phoneStartedAt: string | null;
  deadline: string;
}

export interface Job extends JobSummary {
  isPaused: boolean;
  remainingDays: number;
  isOverdue: boolean;
  isStartedLate: boolean;
  // The default of a priority that was changed after the deadline was set.
  suggestedDeadline: string | null;
  events: DeadlineEvent[];
  submissions: { id: number }[];
}

export interface EarlierJob extends JobSummary {
  endedAt: string;
  endReason: string;
}

export interface AssignQueueIssue extends IssueSummary {
  priority: Priority;
  job: Job | null;
}

export interface AssignIssue extends IssueSummary {
  priority: Priority | null;
  supportCount: number;
  today: string;
  // Null before a priority is set.
  defaultDeadline: {
    deadline: string;
    workingDays: number;
    skipped: CalendarPeriod[];
  } | null;
  restrictedPeriods: CalendarPeriod[];
  job: Job | null;
  earlierJobs: EarlierJob[];
}

export interface Contractor {
  id: number;
  companyName: string;
  contactPhone: string | null;
  openJobs: number;
  figures: Figures;
}

export interface AssignQueue {
  issues: AssignQueueIssue[];
  priorityNames: PriorityNames;
  page: number;
  pageSize: number;
  total: number;
}

export interface AssignData {
  issue: AssignIssue;
  priorityNames: PriorityNames;
  contractors: Contractor[];
}

export interface NewJob {
  contractorId: number;
  deadline: string;
  instructions: string;
}

export function getAssignQueue(page: number): Promise<AssignQueue> {
  return getJson(`/officer/assignments?page=${page}`);
}

export async function getAssignData(id: number): Promise<AssignData> {
  const [assignment, { contractors }] = await Promise.all([
    getJson<Omit<AssignData, "contractors">>(
      `/officer/issues/${id}/assignment`,
    ),
    getJson<Pick<AssignData, "contractors">>("/officer/contractors"),
  ]);
  return { ...assignment, contractors };
}

async function act(
  id: number,
  action: string,
  body: object,
): Promise<AssignIssue> {
  const { issue } = await postJson<{ issue: AssignIssue }>(
    `/officer/issues/${id}/${action}`,
    body,
  );
  return issue;
}

export const assign = (id: number, job: NewJob) => act(id, "assign", job);

export const reassign = (id: number, job: NewJob, reason: string) =>
  act(id, "reassign", { ...job, reason });

export const moveDeadline = (id: number, deadline: string, reason: string) =>
  act(id, "deadline", { deadline, reason });

export const pauseDeadline = (id: number, reason: string) =>
  act(id, "deadline/pause", { reason });

export const resumeDeadline = (id: number, reason: string) =>
  act(id, "deadline/resume", { reason });

// Only jobs with the priority HIGH are planned in a restricted period.
export function restrictedPeriodOf(
  issue: AssignIssue,
  day: string,
): CalendarPeriod | undefined {
  return issue.priority === "HIGH"
    ? issue.restrictedPeriods.find(
        (period) => period.firstDay <= day && day <= period.lastDay,
      )
    : undefined;
}
