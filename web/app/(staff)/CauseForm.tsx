import { useState } from "react";
import type { Cause } from "@/lib/trackRecord";
import { messages } from "@/messages";
import { ActionDialog } from "./ActionDialog";
import { CauseFields } from "./CauseFields";

const { trackRecord } = messages;

interface Props<Result> {
  title: string;
  onSave: (cause: Cause, reason: string) => Promise<Result>;
  onDone: (result: Result, message: string) => void;
  onClose: () => void;
  onReload?: () => void;
}

export function CauseForm<Result>({ onSave, ...dialog }: Props<Result>) {
  const [cause, setCause] = useState<Cause | "">("");
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return cause && reason.trim() ? onSave(cause, reason) : null;
  }

  return (
    <ActionDialog
      {...dialog}
      note={trackRecord.causeNote}
      submitLabel={trackRecord.saveCause}
      doneMessage={trackRecord.causeSaved}
      onSubmit={submit}
    >
      {(busy) => (
        <CauseFields
          cause={cause}
          onCause={setCause}
          reason={reason}
          onReason={setReason}
          isChecked={isChecked}
          disabled={busy}
        />
      )}
    </ActionDialog>
  );
}
