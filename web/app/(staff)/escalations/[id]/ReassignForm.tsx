import { useState } from "react";
import { DateField } from "@/components/DateField";
import { Message } from "@/components/Message";
import { OptionList } from "@/components/OptionList";
import { TextField } from "@/components/TextField";
import { reassignJob, type Escalation } from "@/lib/escalations";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";
import { ReasonField } from "../../ReasonField";
import { deadlineError } from "../../assign/[id]/deadlineError";
import { RecordLinks } from "../../assign/[id]/RecordLinks";

const { assign, escalations } = messages;
const { reassign } = escalations;

interface Props extends FormProps<Escalation> {
  change: NonNullable<Escalation["change"]>;
}

export function ReassignForm({ issue: job, change, ...rest }: Props) {
  const [contractorId, setContractorId] = useState<number | null>(null);
  const [deadline, setDeadline] = useState(change.defaultDeadline);
  const [instructions, setInstructions] = useState(job.instructions ?? "");
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const dateError = deadlineError(deadline, change.today);

  function submit() {
    setIsChecked(true);
    return contractorId !== null && !dateError && reason.trim()
      ? reassignJob(job, { contractorId, deadline, instructions }, reason)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={reassign.title}
      note={reassign.note}
      submitLabel={reassign.submit}
      doneMessage={reassign.done}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          {change.contractors.length === 0 ? (
            <Message kind="info" title={assign.noContractors} />
          ) : (
            <OptionList
              label={assign.contractor}
              options={change.contractors.map(
                ({ id, companyName, openJobs }) => ({
                  id,
                  content: `${companyName}, ${assign.openJobs(openJobs)}`,
                }),
              )}
              selected={contractorId}
              onSelect={setContractorId}
              error={
                isChecked && contractorId === null
                  ? assign.contractorMissing
                  : undefined
              }
              disabled={busy}
            />
          )}
          {change.contractors.length > 0 && (
            <RecordLinks contractors={change.contractors} />
          )}
          <DateField
            label={assign.deadline}
            min={change.today}
            value={deadline}
            onChange={setDeadline}
            error={isChecked ? dateError : undefined}
            disabled={busy}
          />
          <TextField
            label={assign.instructionsOptional}
            multiline
            maxLength={1000}
            value={instructions}
            onChange={setInstructions}
            disabled={busy}
          />
          <ReasonField
            label={assign.reason}
            hint={reassign.hint}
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
