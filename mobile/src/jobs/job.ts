import type { Job, Submission } from "../api/jobs";
import { isWaiting, type QueuedItem } from "../offline/actions";
import { dayInCity, formatDate } from "../lib/dates";
import type { TimelineStep } from "../report/timeline";

export type Stage = "toStart" | "inProgress" | "waiting";

export function stageOf(job: Job): Stage {
  if (!job.startedAt) {
    return "toStart";
  }
  return job.submissions.at(-1)?.state === "SUBMITTED"
    ? "waiting"
    : "inProgress";
}

export interface QueuedJob {
  job: Job;
  isStartWaiting: boolean;
  isRepairWaiting: boolean;
}

// The job as the contractor left it, with what still waits on the phone. So
// photos can follow a start that has no signal yet.
export function withQueued(job: Job, items: QueuedItem[]): QueuedJob {
  const actions = items
    .filter(isWaiting)
    .map(({ action }) => action)
    .filter((action) => "jobId" in action && action.jobId === job.jobId);
  const start = actions.find((action) => action.type === "START");
  return {
    job:
      start && !job.startedAt
        ? {
            ...job,
            startedAt: start.startedAt,
            isMultiDay: job.remainingDays > 1,
          }
        : job,
    isStartWaiting: start !== undefined,
    isRepairWaiting: actions.some(({ type }) => type === "REPAIR"),
  };
}

export function lastRejection(job: Job): Submission | undefined {
  const last = job.submissions.at(-1);
  return last?.state === "REJECTED" ? last : undefined;
}

export function dueText(
  job: Pick<Job, "deadline" | "remainingDays" | "isPaused" | "isOverdue">,
  now = new Date(),
): string {
  const { deadline, remainingDays, isPaused, isOverdue } = job;
  const days = Math.abs(remainingDays);
  const count = `${days} working ${days === 1 ? "day" : "days"}`;
  if (isPaused) {
    return isOverdue
      ? "Deadline paused, overdue"
      : `Deadline paused, ${count} left`;
  }
  if (isOverdue) {
    return days === 0 ? "Overdue" : `Overdue by ${count}`;
  }
  if (days > 0) {
    return `Due in ${count}`;
  }
  // Only days off are left, or none.
  return deadline === dayInCity(now)
    ? "Due today"
    : `Due on ${formatDate(deadline)}`;
}

// Why the deadline is not the first one, or why it stands still.
export function deadlineReason(job: Job): string | null {
  return job.events.at(-1)?.reason ?? null;
}

export function workSteps(job: Job): TimelineStep[] {
  const steps: (TimelineStep & { at: string })[] = [];
  if (job.startedAt) {
    steps.push({ title: "Work started", state: "done", at: job.startedAt });
  }
  for (const update of job.progressUpdates) {
    steps.push({
      title: "Progress photo",
      state: "done",
      at: update.receivedAt,
      text: update.note ?? undefined,
      photos: photosOf(update, "Progress photo"),
    });
  }
  for (const submission of job.submissions) {
    steps.push({
      title: "Repair photos sent",
      state: submission.state === "SUBMITTED" ? "current" : "done",
      at: submission.receivedAt,
      text: submission.note ?? undefined,
      photos: photosOf(submission, "Repair photo"),
    });
    if (submission.state === "REJECTED" && submission.decidedAt) {
      steps.push({
        title: submission.isPartlyRepaired
          ? "Remaining work to finish"
          : "Repair not accepted",
        state: submission.isPartlyRepaired ? "done" : "closed",
        at: submission.decidedAt,
        text: submission.decisionReason ?? undefined,
        photos: photosOf(
          { photos: submission.sitePhotos },
          "Site photo of SMKC",
        ),
      });
    }
  }
  return steps.sort((a, b) => a.at.localeCompare(b.at));
}

function photosOf({ photos }: Pick<Submission, "photos">, name: string) {
  return photos.map(({ thumbnailUrl }, index) => ({
    path: thumbnailUrl,
    description: photos.length > 1 ? `${name} ${index + 1}` : name,
  }));
}
