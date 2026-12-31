import { Message } from "@/components/Message";
import { restrictedPeriodOf, type AssignIssue } from "@/lib/assignments";
import { formatPeriod } from "@/lib/format";
import { messages } from "@/messages";

export function RestrictedNote({
  issue,
  deadline,
}: {
  issue: AssignIssue;
  deadline: string;
}) {
  const period = restrictedPeriodOf(issue, deadline);
  return (
    period && (
      <Message
        kind="info"
        title={messages.assign.restricted}
        message={formatPeriod(period)}
      />
    )
  );
}
