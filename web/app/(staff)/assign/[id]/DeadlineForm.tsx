import { useState } from "react";
import { DateField } from "@/components/DateField";
import { TextField } from "@/components/TextField";
import { moveDeadline, type AssignIssue, type Job } from "@/lib/assignments";
import { formatDay } from "@/lib/format";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";
import { deadlineError } from "./deadlineError";
import { RestrictedNote } from "./RestrictedNote";

const { actions, assign } = messages;

interface Props extends FormProps<AssignIssue> {
  job: Job;
}

export function DeadlineForm({ issue, job, ...rest }: Props) {
  const [deadline, setDeadline] = useState(
    job.suggestedDeadline ?? job.deadline,
  );
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const dateError =
    deadlineError(deadline, issue.today) ??
    (deadline === job.deadline ? assign.move.unchanged : undefined);

  function submit() {
    setIsChecked(true);
    return !dateError && reason.trim()
      ? moveDeadline(issue.id, deadline, reason)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={assign.move.title}
      note={assign.move.note(formatDay(job.deadline))}
      submitLabel={assign.move.submit}
      doneMessage={assign.move.done}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          <DateField
            label={assign.move.deadline}
            min={issue.today}
            value={deadline}
            onChange={setDeadline}
            error={isChecked ? dateError : undefined}
            disabled={busy}
          />
          <RestrictedNote issue={issue} deadline={deadline} />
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
        </>
      )}
    </ActionDialog>
  );
}
