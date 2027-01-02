import { useState } from "react";
import { decideRejection, type Rejection } from "@/lib/rejections";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";
import { ReasonField } from "../../ReasonField";

const { actions, rejections } = messages;

export type RejectionAction = keyof typeof rejections.forms;

interface Props extends FormProps<Rejection> {
  action: RejectionAction;
}

export function RejectionForm({ issue, action, ...rest }: Props) {
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const texts = rejections.forms[action];

  function submit() {
    setIsChecked(true);
    return reason.trim() ? decideRejection(issue, action, reason) : null;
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
        <ReasonField
          label={rejections.reason}
          hint={actions.citizenReads}
          value={reason}
          onChange={setReason}
          isChecked={isChecked}
          disabled={busy}
        />
      )}
    </ActionDialog>
  );
}
