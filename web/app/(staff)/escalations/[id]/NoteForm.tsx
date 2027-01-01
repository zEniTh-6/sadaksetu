import { useState } from "react";
import {
  recordIntervention,
  requestAction,
  type Escalation,
} from "@/lib/escalations";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";
import { ReasonField } from "../../ReasonField";

const { escalations } = messages;

interface Props extends FormProps<Escalation> {
  action: "request" | "intervention";
}

export function NoteForm({ issue: job, action, ...rest }: Props) {
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const texts = escalations[action];
  const save = action === "request" ? requestAction : recordIntervention;

  function submit() {
    setIsChecked(true);
    return reason.trim() ? save(job, reason) : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={texts.title}
      note={
        typeof texts.note === "string"
          ? texts.note
          : texts.note(job.officer.fullName)
      }
      submitLabel={texts.submit}
      doneMessage={texts.done}
      onSubmit={submit}
    >
      {(busy) => (
        <ReasonField
          label={texts.reason}
          hint={escalations.reasonHint}
          value={reason}
          onChange={setReason}
          isChecked={isChecked}
          disabled={busy}
        />
      )}
    </ActionDialog>
  );
}
