import { useState } from "react";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import { requestSiteCheck, type ReviewIssue } from "@/lib/issues";
import type { CheckReason } from "@/lib/siteChecks";
import { messages } from "@/messages";
import { ActionDialog, type FormProps } from "../../ActionDialog";

const { actions, siteChecks } = messages;
const { form } = siteChecks;

export function SiteCheckForm({ issue, ...rest }: FormProps<ReviewIssue>) {
  const [reason, setReason] = useState<CheckReason | "">("");
  const [note, setNote] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const isNoteMissing = reason === "OTHER" && !note.trim();

  function submit() {
    setIsChecked(true);
    return reason && !isNoteMissing
      ? requestSiteCheck(issue.id, reason, note)
      : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={actions.siteCheck}
      note={form.note}
      submitLabel={actions.siteCheck}
      doneMessage={actions.done.siteCheck}
      onSubmit={submit}
    >
      {(busy) => (
        <>
          <SelectField
            label={form.reason}
            placeholder={form.choose}
            options={siteChecks.reasons}
            value={reason}
            onChange={setReason}
            error={isChecked && !reason ? form.choose : undefined}
            disabled={busy}
          />
          <TextField
            label={reason === "OTHER" ? form.details : form.detailsOptional}
            multiline
            maxLength={1000}
            required={reason === "OTHER"}
            value={note}
            onChange={setNote}
            error={isChecked && isNoteMissing ? form.missing : undefined}
            disabled={busy}
          />
        </>
      )}
    </ActionDialog>
  );
}
