import { Button } from "@/components/Button";
import { messages } from "@/messages";

export function RefreshButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      label={messages.queue.refresh}
      icon="refresh"
      kind="secondary"
      onClick={onClick}
    />
  );
}
