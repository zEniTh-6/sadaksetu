import { useState } from "react";
import { TextField } from "@/components/TextField";
import { approveRepair, type RepairDetails } from "@/lib/repairs";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { actions, evidence } = messages;

interface Props extends Omit<FormProps<RepairDetails>, "issue"> {
  submissionId: number;
  needsReason: boolean;
}

export function ApproveForm({ submissionId, needsReason, ...rest }: Props) {
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const isMissing = needsReason && !reason.trim();

  function submit() {
    setIsChecked(true);
    return isMissing ? null : approveRepair(submissionId, reason);
  }

  return (
    <ActionDialog
      {...rest}
      title={evidence.approve.title}
      note={evidence.approve.note}
      submitLabel={evidence.approve.submit}
      doneMessage={evidence.approve.done}
      onSubmit={submit}
    >
      {(busy) =>
        needsReason && (
          <TextField
            label={evidence.approve.reason}
            hint={evidence.approve.reasonHint}
            multiline
            maxLength={1000}
            required
            value={reason}
            onChange={setReason}
            error={isChecked && isMissing ? actions.reasonMissing : undefined}
            disabled={busy}
          />
        )
      }
    </ActionDialog>
  );
}
