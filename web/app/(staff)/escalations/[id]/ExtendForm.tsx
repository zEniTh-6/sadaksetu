import { useState } from "react";
import { DateField } from "@/components/DateField";
import { extendDeadline, type Escalation } from "@/lib/escalations";
import { formatDay } from "@/lib/format";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";
import { ReasonField } from "../../ReasonField";
import { deadlineError } from "../../assign/[id]/deadlineError";

const { extend } = messages.escalations;

interface Props extends FormProps<Escalation> {
  change: NonNullable<Escalation["change"]>;
}

export function ExtendForm({ issue: job, change, ...rest }: Props) {
  const [deadline, setDeadline] = useState("");
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const dateError =
    deadlineError(deadline, change.today) ??
    (deadline <= job.deadline ? extend.later : undefined);

  function submit() {
    setIsChecked(true);
    return !dateError && reason.trim()
      ? extendDeadline(job, deadline, reason)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={extend.title}
      note={extend.note(formatDay(job.deadline))}
      submitLabel={extend.submit}
      doneMessage={extend.done}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          <DateField
            label={messages.assign.move.deadline}
            min={change.today}
            value={deadline}
            onChange={setDeadline}
            error={isChecked ? dateError : undefined}
            disabled={busy}
          />
          <ReasonField
            label={extend.reason}
            hint={extend.hint}
            value={reason}
            onChange={setReason}
            isChecked={isChecked}
            disabled={busy}
          />
        </>
      )}
    </ActionDialog>
  );
}
