import { useState } from "react";
import { TextField } from "@/components/TextField";
import type { AssignIssue } from "@/lib/assignments";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { actions, assign } = messages;

interface Props extends FormProps<AssignIssue> {
  texts: { title: string; note: string; submit: string; done: string };
  save: (id: number, reason: string) => Promise<AssignIssue>;
}

// Pauses or resumes the deadline.
export function ClockForm({ issue, texts, save, ...rest }: Props) {
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return reason.trim() ? save(issue.id, reason) : null;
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
          label={assign.reason}
          hint={assign.contractorReads}
          multiline
          maxLength={1000}
          required
          value={reason}
          onChange={setReason}
          error={
            isChecked && !reason.trim() ? actions.reasonMissing : undefined
          }
          disabled={busy}
        />
      )}
    </ActionDialog>
  );
}
