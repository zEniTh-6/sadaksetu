import type { ReactNode } from "react";
import { Dialog } from "@/components/Dialog";
import type { ReviewIssue } from "@/lib/issues";
import { useAction } from "@/lib/useAction";
import { ActionFailed } from "../../ActionFailed";

export interface ActionProps {
  issue: ReviewIssue;
  onDone: (issue: ReviewIssue, message: string) => void;
  onReload: () => void;
}

export interface FormProps extends ActionProps {
  onClose: () => void;
}

interface Props extends Omit<FormProps, "issue"> {
  title: string;
  note?: string;
  submitLabel: string;
  danger?: boolean;
  doneMessage: string;
  // Returns null if a field still has to be filled in.
  onSubmit: () => Promise<ReviewIssue> | null;
  children: (busy: boolean) => ReactNode;
}

export function ActionDialog({
  doneMessage,
  onSubmit,
  onDone,
  onReload,
  children,
  ...dialog
}: Props) {
  const { busy, error, run } = useAction();

  function submit() {
    void run(async () => {
      const saving = onSubmit();
      if (saving) {
        onDone(await saving, doneMessage);
        dialog.onClose();
      }
    });
  }

  return (
    <Dialog {...dialog} busy={busy} onSubmit={submit}>
      {children(busy)}
      {error && <ActionFailed error={error} onReload={onReload} />}
    </Dialog>
  );
}
