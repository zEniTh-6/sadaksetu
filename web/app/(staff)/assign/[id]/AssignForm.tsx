import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DateField } from "@/components/DateField";
import { Message } from "@/components/Message";
import { OptionList } from "@/components/OptionList";
import { SectionTitle } from "@/components/SectionTitle";
import { TextField } from "@/components/TextField";
import {
  assign,
  reassign,
  type AssignIssue,
  type Contractor,
} from "@/lib/assignments";
import { formatDay, formatPeriod } from "@/lib/format";
import { useAction } from "@/lib/useAction";
import { messages } from "@/messages";
import { ActionFailed } from "../../ActionFailed";
import { RecordFigures } from "../../RecordFigures";
import styles from "../Assign.module.css";
import { deadlineError } from "./deadlineError";
import { RecordLinks } from "./RecordLinks";
import { RestrictedNote } from "./RestrictedNote";

const { actions, assign: texts } = messages;

interface Props {
  issue: AssignIssue;
  defaultDeadline: NonNullable<AssignIssue["defaultDeadline"]>;
  contractors: Contractor[];
  onDone: (message: string) => void;
  onReload: () => void;
}

export function AssignForm({
  issue,
  defaultDeadline,
  contractors,
  onDone,
  onReload,
}: Props) {
  const { job } = issue;
  const [contractorId, setContractorId] = useState<number | null>(null);
  const [deadline, setDeadline] = useState(defaultDeadline.deadline);
  const [instructions, setInstructions] = useState(job?.instructions ?? "");
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const { busy, error, run } = useAction();

  const choices = contractors.filter(({ id }) => id !== job?.contractor.id);
  const dateError = deadlineError(deadline, issue.today);
  const reasonMissing = job !== null && !reason.trim();

  function submit() {
    setIsChecked(true);
    if (contractorId === null || dateError || reasonMissing) {
      return;
    }
    const newJob = { contractorId, deadline, instructions };
    void run(async () => {
      if (job) {
        await reassign(issue.id, newJob, reason);
      } else {
        await assign(issue.id, newJob);
      }
      onDone(job ? texts.reassigned : texts.done);
    });
  }

  return (
    <Card>
      <form
        className={styles.section}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <SectionTitle
          title={job ? texts.reassignTitle : texts.formTitle}
          note={job ? texts.reassignNote : undefined}
        />
        {choices.length === 0 ? (
          <Message kind="info" title={texts.noContractors} />
        ) : (
          <OptionList
            label={texts.contractor}
            options={choices.map((contractor) => ({
              id: contractor.id,
              content: (
                <div className={styles.section}>
                  <span className={styles.strong}>
                    {contractor.companyName}
                  </span>
                  <RecordFigures figures={contractor.figures} />
                </div>
              ),
            }))}
            selected={contractorId}
            onSelect={setContractorId}
            error={
              isChecked && contractorId === null
                ? texts.contractorMissing
                : undefined
            }
            disabled={busy}
          />
        )}
        {choices.length > 0 && <RecordLinks contractors={choices} />}
        <DateField
          label={texts.deadline}
          min={issue.today}
          hint={texts.defaultDeadline(
            formatDay(defaultDeadline.deadline),
            defaultDeadline.workingDays,
          )}
          value={deadline}
          onChange={setDeadline}
          error={isChecked ? dateError : undefined}
          disabled={busy}
        />
        {defaultDeadline.skipped.length > 0 && (
          <Message
            kind="info"
            icon="schedule"
            title={texts.skipped}
            message={defaultDeadline.skipped.map(formatPeriod).join(", ")}
          />
        )}
        <RestrictedNote issue={issue} deadline={deadline} />
        <TextField
          label={texts.instructionsOptional}
          multiline
          maxLength={1000}
          value={instructions}
          onChange={setInstructions}
          disabled={busy}
        />
        {job && (
          <TextField
            label={texts.reason}
            hint={texts.bothRead}
            multiline
            maxLength={1000}
            required
            value={reason}
            onChange={setReason}
            error={
              isChecked && reasonMissing ? actions.reasonMissing : undefined
            }
            disabled={busy}
          />
        )}
        {error && <ActionFailed error={error} onReload={onReload} />}
        <div className={styles.buttons}>
          <Button
            type="submit"
            label={job ? texts.reassignSubmit : texts.submit}
            loading={busy}
            disabled={choices.length === 0}
          />
        </div>
      </form>
    </Card>
  );
}
