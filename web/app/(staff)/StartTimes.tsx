import { formatDateTime } from "@/lib/format";
import { messages } from "@/messages";

const { assign } = messages;

// The official start is when the server heard of it. Without signal, the
// contractor pressed the button earlier.
export function StartTimes({
  startedAt,
  phoneStartedAt,
}: {
  startedAt: string | null;
  phoneStartedAt: string | null;
}) {
  if (!startedAt) {
    return assign.notStarted;
  }
  return (
    <>
      <p>{formatDateTime(startedAt)}</p>
      {phoneStartedAt && (
        <p>{assign.phoneStart(formatDateTime(phoneStartedAt))}</p>
      )}
    </>
  );
}
