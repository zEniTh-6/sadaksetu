import { Message } from "@/components/Message";
import type { ActionError } from "@/lib/useAction";
import { messages } from "@/messages";

interface Props {
  error: ActionError;
  onReload?: () => void;
}

export function ActionFailed({ error, onReload }: Props) {
  const canReload = error.isOutdated && onReload;
  return (
    <Message
      title={messages.actions.failed}
      message={
        canReload
          ? `${error.message} ${messages.errors.outdated}`
          : error.message
      }
      actionLabel={canReload ? messages.errors.reload : undefined}
      onAction={onReload}
    />
  );
}
