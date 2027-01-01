import type { ReactNode } from "react";
import { Dialog } from "@/components/Dialog";
import { useAction } from "@/lib/useAction";
import { ActionFailed } from "./ActionFailed";

export interface ActionProps<Issue> {
  issue: Issue;
  onDone: (issue: Issue, message: string) => void;
  onReload: () => void;
}

export interface FormProps<Issue> extends ActionProps<Issue> {
  onClose: () => void;
}

interface Props<Issue> extends Omit<FormProps<Issue>, "issue" | "onReload"> {
  // Only for a page that can load its report again.
  onReload?: () => void;
  title: string;
  note?: string;
  submitLabel: string;
  danger?: boolean;
  doneMessage: string;
  // Returns null if a field still has to be filled in.
  onSubmit: () => Promise<Issue> | null;
  children?: (busy: boolean) => ReactNode;
}

export function ActionDialog<Issue>({
  doneMessage,
  onSubmit,
  onDone,
  onReload,
  children,
  ...dialog
}: Props<Issue>) {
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
      {children?.(busy)}
      {error && <ActionFailed error={error} onReload={onReload} />}
    </Dialog>
  );
}
