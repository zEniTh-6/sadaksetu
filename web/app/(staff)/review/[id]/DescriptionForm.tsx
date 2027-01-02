import { useState } from "react";
import { Recording } from "@/components/Recording";
import { TextField } from "@/components/TextField";
import { checkDescription, type ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { voice } = messages;

export function DescriptionForm({ issue, ...rest }: FormProps<ReviewIssue>) {
  const hasText = ["UNCHECKED", "OFFICER"].includes(issue.voice!.textState);
  const [text, setText] = useState(hasText ? issue.description : "");
  const [isChecked, setIsChecked] = useState(false);

  function submit() {
    setIsChecked(true);
    return text.trim() ? checkDescription(issue.id, text) : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={voice.check}
      note={voice.checkNote}
      submitLabel={voice.save}
      doneMessage={voice.saved}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          {issue.voice!.isKept && <Recording issueId={issue.id} />}
          <TextField
            label={voice.text}
            multiline
            maxLength={1000}
            required
            value={text}
            onChange={setText}
            error={isChecked && !text.trim() ? voice.missing : undefined}
            disabled={busy}
          />
        </>
      )}
    </ActionDialog>
  );
}
