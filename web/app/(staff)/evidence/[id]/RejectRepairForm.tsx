import { useState } from "react";
import { TextField } from "@/components/TextField";
import { rejectRepair, type RepairDetails } from "@/lib/repairs";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { actions, assign, evidence } = messages;

interface Props extends Omit<FormProps<RepairDetails>, "issue"> {
  submissionId: number;
}

export function RejectRepairForm({ submissionId, ...rest }: Props) {
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return reason.trim() ? rejectRepair(submissionId, reason) : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={evidence.reject.title}
      note={evidence.reject.note}
      submitLabel={evidence.reject.submit}
      danger
      doneMessage={evidence.reject.done}
      onSubmit={submit}
    >
      {(busy) => (
        <TextField
          label={evidence.reject.reason}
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
