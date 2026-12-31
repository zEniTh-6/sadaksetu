import { messages } from "@/messages";

export function deadlineError(
  deadline: string,
  today: string,
): string | undefined {
  if (!deadline) {
    return messages.assign.deadlineMissing;
  }
  return deadline < today ? messages.assign.deadlinePast : undefined;
}
