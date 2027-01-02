import { useState } from "react";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import { decideDispute, type DisputeDetails } from "@/lib/disputes";
import type { Cause } from "@/lib/trackRecord";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";
import { CauseFields } from "../../CauseFields";

const { actions, disputes } = messages;

export type DisputeAction = keyof typeof disputes.forms;
type ReopenTo = keyof typeof disputes.reopenTo;

interface Props extends FormProps<DisputeDetails> {
  action: DisputeAction;
}

export function DisputeForm({ issue, action, ...rest }: Props) {
  const [reopenTo, setReopenTo] = useState<ReopenTo | "">("");
  const [reason, setReason] = useState("");
  const [cause, setCause] = useState<Cause | "">("");
  const [causeReason, setCauseReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const texts = disputes.forms[action];
  const isReopening = action === "reopen";

  function submit() {
    setIsChecked(true);
    if (!reason.trim()) {
      return null;
    }
    if (!isReopening) {
      return decideDispute(issue, action, reason);
    }
    return reopenTo && cause && causeReason.trim()
      ? decideDispute(issue, action, reason, {
          decision: reopenTo,
          cause,
          causeReason,
        })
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
          {isReopening && (
            <CauseFields
              cause={cause}
              onCause={setCause}
              reason={causeReason}
              onReason={setCauseReason}
              isChecked={isChecked}
              disabled={busy}
            />
          )}
        </>
      )}
    </ActionDialog>
  );
}
