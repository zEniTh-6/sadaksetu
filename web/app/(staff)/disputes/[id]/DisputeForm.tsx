import { useState } from "react";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import { decideDispute, type DisputeDetails } from "@/lib/disputes";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { actions, disputes } = messages;

export type DisputeAction = keyof typeof disputes.forms;
type ReopenTo = keyof typeof disputes.reopenTo;

interface Props extends FormProps<DisputeDetails> {
  action: DisputeAction;
}

export function DisputeForm({ issue, action, ...rest }: Props) {
  const [reopenTo, setReopenTo] = useState<ReopenTo | "">("");
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const texts = disputes.forms[action];
  const isReopening = action === "reopen";

  function submit() {
    setIsChecked(true);
    return reason.trim() && (reopenTo || !isReopening)
      ? decideDispute(issue, action, reason, reopenTo || undefined)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={texts.title}
      note={texts.note}
      submitLabel={texts.submit}
      danger={action === "dismiss"}
      doneMessage={texts.done}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          {isReopening && (
            <SelectField
              label={disputes.whoRepairs}
              placeholder={disputes.choose}
              options={disputes.reopenTo}
              value={reopenTo}
              onChange={setReopenTo}
              error={isChecked && !reopenTo ? disputes.choose : undefined}
              disabled={busy}
            />
          )}
          <TextField
            label={disputes.reason}
            hint={disputes.reasonHint}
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
        </>
      )}
    </ActionDialog>
  );
}
