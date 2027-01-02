import { formatDateTime, formatDay } from "@/lib/format";
import type { LateArrival as Times } from "@/lib/repairs";
import { messages } from "@/messages";

// A repair that was photographed in time and arrived after the deadline.
export function LateArrival({ times }: { times: Times | null }) {
  return (
    times && (
      <p>
        {messages.evidence.lateArrival(
          formatDateTime(times.takenAt),
          formatDateTime(times.receivedAt),
          formatDay(times.deadline),
        )}
      </p>
    )
  );
}
