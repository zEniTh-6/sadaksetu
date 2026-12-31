import { useState } from "react";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import { rejectIssue, type RejectReason, type ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { actions, reject } = messages;

export function RejectForm({ issue, ...rest }: FormProps<ReviewIssue>) {
  const [reason, setReason] = useState<RejectReason | "">("");
  const [details, setDetails] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const needsDetails = reason === "OTHER";
  const detailsMissing = needsDetails && !details.trim();

  function submit() {
    setIsChecked(true);
    return reason && !detailsMissing
      ? rejectIssue(issue.id, reason, details)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={reject.title}
      note={actions.citizenReads}
      submitLabel={actions.reject}
      danger
      doneMessage={actions.done.reject}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          <SelectField
            label={reject.reason}
            placeholder={reject.choose}
            options={reject.reasons}
            value={reason}
            onChange={setReason}
            error={isChecked && !reason ? reject.choose : undefined}
            disabled={busy}
          />
          <TextField
            label={needsDetails ? reject.details : reject.detailsOptional}
            multiline
            maxLength={900}
            required={needsDetails}
            value={details}
            onChange={setDetails}
            error={
              isChecked && detailsMissing ? reject.detailsMissing : undefined
            }
            disabled={busy}
          />
        </>
      )}
    </ActionDialog>
  );
}
