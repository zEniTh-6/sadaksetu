import { useState } from "react";
import { TextField } from "@/components/TextField";
import { decideRepair, type RepairDetails } from "@/lib/repairs";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

interface Props extends FormProps<RepairDetails> {
  visitId: number;
  action: "reject" | "ask-visit";
  texts: {
    submit: string;
    title: string;
    note: string;
    reason: string;
    done: string;
  };
  hint: string;
  danger?: boolean;
}

export function ReasonForm({
  issue,
  visitId,
  action,
  texts,
  hint,
  ...rest
}: Props) {
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return reason.trim()
      ? decideRepair(issue.id, action, visitId, reason)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={texts.title}
      note={texts.note}
      submitLabel={texts.submit}
      doneMessage={texts.done}
      onSubmit={submit}
    >
      {(busy) => (
        <TextField
          label={texts.reason}
          hint={hint}
          multiline
          maxLength={1000}
          required
          value={reason}
          onChange={setReason}
          error={
            isChecked && !reason.trim()
              ? messages.actions.reasonMissing
              : undefined
          }
          disabled={busy}
        />
      )}
    </ActionDialog>
  );
}
