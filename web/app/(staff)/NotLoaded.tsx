import { EmptyState } from "@/components/EmptyState";
import { messages } from "@/messages";

interface Props {
  title: string;
  error: string | undefined;
  onRetry: () => void;
}

// Loading, as long as there is no error.
export function NotLoaded({ title, error, onRetry }: Props) {
  return error ? (
    <EmptyState
      kind="error"
      title={title}
      message={error}
      actionLabel={messages.common.retry}
      onAction={onRetry}
    />
  ) : (
    <EmptyState kind="loading" title={messages.common.loading} />
  );
}
