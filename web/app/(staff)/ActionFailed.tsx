import { Message } from "@/components/Message";
import type { ActionError } from "@/lib/useAction";
import { messages } from "@/messages";

interface Props {
  error: ActionError;
  onReload: () => void;
}

export function ActionFailed({ error, onReload }: Props) {
  return (
    <Message
      title={messages.actions.failed}
      message={
        error.isOutdated
          ? `${error.message} ${messages.errors.outdated}`
          : error.message
      }
      actionLabel={error.isOutdated ? messages.errors.reload : undefined}
      onAction={onReload}
    />
  );
}
