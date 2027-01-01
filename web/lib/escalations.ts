import { getJson, postJson } from "./api";
import type { AuditEntry } from "./auditLog";
import type { DeadlineEvent, NewJob } from "./assignments";
import type { OpenJob } from "./overview";

export interface Escalation extends OpenJob {
  assignedBy: string;
  assignedAt: string;
  instructions: string | null;
  isOpen: boolean;
  clockEvents: DeadlineEvent[];
  history: AuditEntry[];
  // Null if only an Officer may change the job.
  change: {
    today: string;
    defaultDeadline: string;
    contractors: { id: number; companyName: string; openJobs: number }[];
  } | null;
}

export function getEscalations() {
  return getJson<{ overdue: OpenJob[]; paused: OpenJob[] }>(
    "/admin/escalations",
  );
}

export async function getEscalation(id: number): Promise<Escalation> {
  return (await getJson<{ issue: Escalation }>(`/admin/escalations/${id}`))
    .issue;
}

// The API refuses if the job is no longer as this page showed it.
async function act(
  job: Escalation,
  action: string,
  body: object,
): Promise<Escalation> {
  const { jobId, officer, deadline, isPaused } = job;
  const { issue } = await postJson<{ issue: Escalation }>(
    `/admin/escalations/${job.id}/${action}`,
    { ...body, seen: { jobId, officerId: officer.id, deadline, isPaused } },
  );
  return issue;
}

export const requestAction = (job: Escalation, reason: string) =>
  act(job, "request-action", { reason });

export const recordIntervention = (job: Escalation, reason: string) =>
  act(job, "interventions", { reason });

export const extendDeadline = (
  job: Escalation,
  deadline: string,
  reason: string,
) => act(job, "deadline", { deadline, reason });

export const reassignJob = (job: Escalation, newJob: NewJob, reason: string) =>
  act(job, "reassign", { ...newJob, reason });
