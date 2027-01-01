import { useState } from "react";
import { TextField } from "@/components/TextField";
import { decideRepair, type RepairDetails } from "@/lib/repairs";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { actions, repairs } = messages;

interface Props extends FormProps<RepairDetails> {
  visitId: number;
  needsReason: boolean;
}

export function ApproveForm({ issue, visitId, needsReason, ...rest }: Props) {
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const isMissing = needsReason && !reason.trim();

  function submit() {
    setIsChecked(true);
    return isMissing
      ? null
      : decideRepair(issue.id, "approve", visitId, reason);
  }

  return (
    <ActionDialog
      {...rest}
      title={repairs.approve.title}
      note={repairs.approve.note}
      submitLabel={repairs.approve.submit}
      doneMessage={repairs.approve.done}
      onSubmit={submit}
    >
      {(busy) =>
        needsReason && (
          <TextField
            label={repairs.approve.reason}
            hint={repairs.approve.reasonHint}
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
