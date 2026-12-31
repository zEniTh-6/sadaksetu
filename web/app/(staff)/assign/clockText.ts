import type { Job } from "@/lib/assignments";
import { messages } from "@/messages";

const { assign } = messages;

export function clockText({ isPaused, isOverdue, remainingDays }: Job): string {
  const time = isOverdue
    ? assign.overdue(-remainingDays)
    : assign.remaining(remainingDays);
  return isPaused ? `${assign.paused}, ${time}` : time;
}
