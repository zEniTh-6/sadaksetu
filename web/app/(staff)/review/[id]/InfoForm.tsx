import { useState } from "react";
import { TextField } from "@/components/TextField";
import { requestInfo, type ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { actions, requestInfo: texts } = messages;

export function InfoForm({ issue, ...rest }: FormProps<ReviewIssue>) {
  const [message, setMessage] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  // The same for every try, so that a retry does not send the question twice.
  const [clientRequestId] = useState(() => crypto.randomUUID());

  function submit() {
    setIsChecked(true);
    return message.trim()
      ? requestInfo(issue.id, message, clientRequestId)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={texts.title}
      note={actions.citizenReads}
      submitLabel={actions.requestInfo}
      doneMessage={actions.done.requestInfo}
      onSubmit={submit}
    >
      {(busy) => (
        <TextField
          label={texts.message}
          multiline
          maxLength={1000}
          required
          value={message}
          onChange={setMessage}
          error={isChecked && !message.trim() ? texts.missing : undefined}
          disabled={busy}
        />
      )}
    </ActionDialog>
  );
}
