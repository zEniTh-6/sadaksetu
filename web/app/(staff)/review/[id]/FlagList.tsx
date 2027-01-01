import { flags } from "@sadaksetu/tokens";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { FlagChip } from "@/components/FlagChip";
import { SectionTitle } from "@/components/SectionTitle";
import { TextField } from "@/components/TextField";
import { formatDateTime } from "@/lib/format";
import {
  issueReference,
  reviewFlag,
  type Flag,
  type ReviewIssue,
} from "@/lib/issues";
import { messages } from "@/messages";
import {
  ActionDialog,
  type ActionProps,
  type FormProps,
} from "../../ActionDialog";
import styles from "./ReportReview.module.css";

const { actions, flag: texts, report } = messages;

const ADMIN_FLAGS: string[] = [
  "ESCALATED",
  "DISPUTED",
  "REPAIR_MISMATCH",
  "DAMAGE_VISIBLE",
];

type FlagAction = "clear" | "confirm";

interface Selected {
  flag: Flag;
  action: FlagAction;
}

export function FlagList({ issue, ...rest }: ActionProps<ReviewIssue>) {
  const [selected, setSelected] = useState<Selected | null>(null);
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={report.flags} />
        {issue.flags.length === 0 && (
          <p className={styles.muted}>{report.noFlags}</p>
        )}
        {issue.flags.map((flag) => (
          <FlagItem
            key={flag.id}
            flag={flag}
            onSelect={(action) => setSelected({ flag, action })}
          />
        ))}
      </div>
      {selected && (
        <FlagForm
          {...rest}
          {...selected}
          issue={issue}
          onClose={() => setSelected(null)}
        />
      )}
    </Card>
  );
}

function FlagItem({
  flag,
  onSelect,
}: {
  flag: Flag;
  onSelect: (action: FlagAction) => void;
}) {
  const { label } = flags[flag.type];
  const isForAdmin = ADMIN_FLAGS.includes(flag.type);
  const canConfirm = !flag.confirmation && flag.type !== "VALIDATION_PENDING";
  return (
    <div className={styles.flag}>
      <FlagChip flag={flag.type} />
      <p className={styles.text}>{flag.reason}</p>
      <p className={styles.muted}>
        {texts.raised(formatDateTime(flag.raisedAt))}
      </p>
      {flag.relatedIssueId !== null && (
        <Link href={`/review/${flag.relatedIssueId}`} className={styles.link}>
          {texts.related(issueReference(flag.relatedIssueId))}
        </Link>
      )}
      {flag.confirmation && (
        <p className={styles.text}>
          {texts.confirmed(flag.confirmation.reason)}
        </p>
      )}
      {isForAdmin ? (
        <p className={styles.muted}>{texts.adminOnly}</p>
      ) : (
        <div className={styles.buttons}>
          <Button
            label={actions.clear}
            kind="secondary"
            aria-label={texts.clearTitle(label)}
            onClick={() => onSelect("clear")}
          />
          {canConfirm && (
            <Button
              label={actions.confirm}
              kind="secondary"
              aria-label={texts.confirmTitle(label)}
              onClick={() => onSelect("confirm")}
            />
          )}
        </div>
      )}
    </div>
  );
}

function FlagForm({
  issue,
  flag,
  action,
  ...rest
}: FormProps<ReviewIssue> & Selected) {
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const { label } = flags[flag.type];
  const isClearing = action === "clear";

  function submit() {
    setIsChecked(true);
    return reason.trim() ? reviewFlag(issue.id, flag.id, action, reason) : null;
  }

  return (
    <ActionDialog
      {...rest}
      title={isClearing ? texts.clearTitle(label) : texts.confirmTitle(label)}
      note={isClearing ? texts.clearNote : texts.confirmNote}
      submitLabel={actions[action]}
      doneMessage={actions.done[action]}
      onSubmit={submit}
    >
      {(busy) => (
        <TextField
          label={texts.reason}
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
      )}
    </ActionDialog>
  );
}
