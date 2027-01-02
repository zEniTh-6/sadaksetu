import { useState } from "react";
import { OptionList } from "@/components/OptionList";
import { TextField } from "@/components/TextField";
import { linkDuplicate, type ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";
import { DuplicateSummary } from "./DuplicateList";

const { actions, duplicate } = messages;

export function DuplicateForm({ issue, ...rest }: FormProps<ReviewIssue>) {
  const [mainIssueId, setMainIssueId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return mainIssueId !== null && reason.trim()
      ? linkDuplicate(issue.id, mainIssueId, reason)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={duplicate.title}
      note={duplicate.note}
      submitLabel={actions.duplicate}
      doneMessage={actions.done.duplicate}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          <OptionList
            label={duplicate.choose}
            options={[...issue.possibleDuplicates, ...issue.otherNearby].map(
              (other) => ({
                id: other.id,
                content: (
                  <DuplicateSummary issue={other}>
                    <p>{other.reference}</p>
                  </DuplicateSummary>
                ),
              }),
            )}
            selected={mainIssueId}
            onSelect={setMainIssueId}
            error={
              isChecked && mainIssueId === null ? duplicate.missing : undefined
            }
            disabled={busy}
          />
          <TextField
            label={duplicate.reason}
            hint={actions.citizenReads}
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
