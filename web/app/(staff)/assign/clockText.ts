import type { Job } from "@/lib/assignments";
import { messages } from "@/messages";

const { assign } = messages;

export function clockText({
  isPaused,
  isOverdue,
  remainingDays,
  isStartedLate = false,
}: Pick<Job, "isPaused" | "isOverdue" | "remainingDays"> & {
  isStartedLate?: boolean;
}): string {
  const time = isOverdue
    ? `${isStartedLate ? `${assign.startedLate}. ` : ""}${assign.overdue(-remainingDays)}`
    : assign.remaining(remainingDays);
  return isPaused ? `${assign.paused}, ${time}` : time;
}
