import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Message } from "@/components/Message";
import { SelectField } from "@/components/SelectField";
import { Detail, SidePanel } from "@/components/SidePanel";
import { TextField } from "@/components/TextField";
import { ApiError } from "@/lib/api";
import { formatDay } from "@/lib/format";
import {
  getPriority,
  setPriority,
  type Priority,
  type PriorityIssue,
  type PriorityNames,
} from "@/lib/priorities";
import { useAction } from "@/lib/useAction";
import { messages } from "@/messages";
import { ActionFailed } from "../ActionFailed";
import { FactorList } from "./FactorList";
import styles from "./Prioritise.module.css";

const { prioritise } = messages;

interface Props {
  issue: PriorityIssue;
  names: PriorityNames;
  onChange: (issue: PriorityIssue) => void;
  onReload: () => void;
  onClose: () => void;
}

export function PriorityPanel({
  issue,
  names,
  onChange,
  onReload,
  onClose,
}: Props) {
  const { suggestion } = issue;
  const [choice, setChoice] = useState<Priority | "">("");
  const [reason, setReason] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const { busy, error, run } = useAction();

  const differs = choice !== "" && choice !== suggestion.priority;
  const isChange = issue.priority !== null && choice !== "";
  const needsReason = differs || isChange;
  const reasonMissing = needsReason && !reason.trim();
  const isUnchanged = choice !== "" && choice === issue.priority;

  async function save(priority: Priority) {
    try {
      onChange(
        await setPriority(issue.id, priority, suggestion.priority, reason),
      );
      setChoice("");
      setReason("");
      setIsChecked(false);
      setIsSaved(true);
    } catch (failure) {
      // Shows the new suggestion and leaves the choice and the reason alone.
      if (
        failure instanceof ApiError &&
        failure.code === "SUGGESTION_CHANGED"
      ) {
        onChange(await getPriority(issue.id));
      }
      throw failure;
    }
  }

  function submit() {
    setIsChecked(true);
    setIsSaved(false);
    if (choice && !reasonMissing && !isUnchanged) {
      void run(() => save(choice));
    }
  }

  function choiceError() {
    if (!choice) {
      return prioritise.choose;
    }
    return isUnchanged ? prioritise.unchanged : undefined;
  }

  return (
    <SidePanel
      title={issue.reference}
      note={prioritise.accepted}
      onClose={onClose}
      actions={
        <Button label={prioritise.save} loading={busy} onClick={submit} />
      }
    >
      <Link href={`/review/${issue.id}`} className={styles.strong}>
        {prioritise.openReport}
      </Link>
      <Detail label={prioritise.suggested}>
        <p className={styles.suggestion}>
          {names[suggestion.priority]}, {prioritise.points(suggestion.score)}
        </p>
      </Detail>
      <Detail label={prioritise.current}>
        {issue.priority ? names[issue.priority] : prioritise.notSet}
      </Detail>
      {suggestion.isWithoutAiRisk && (
        <Message kind="info" title={prioritise.withoutAiRisk} />
      )}
      {suggestion.usesPlaceholder && (
        <Message
          kind="info"
          title={prioritise.placeholder}
          message={prioritise.placeholderNote}
        />
      )}
      {suggestion.isRaisedToMinimum && (
        <Message
          kind="info"
          title={prioritise.raised(names[suggestion.priority])}
        />
      )}
      <FactorList suggestion={suggestion} />
      <SelectField
        label={prioritise.priority}
        placeholder={prioritise.choose}
        options={names}
        value={choice}
        onChange={(value) => {
          setChoice(value);
          setIsSaved(false);
        }}
        error={isChecked ? choiceError() : undefined}
        disabled={busy}
      />
      <TextField
        label={needsReason ? prioritise.reason : prioritise.reasonOptional}
        hint={
          differs
            ? prioritise.reasonDiffers
            : isChange
              ? prioritise.reasonChange
              : undefined
        }
        multiline
        maxLength={1000}
        required={needsReason}
        value={reason}
        onChange={setReason}
        error={
          isChecked && reasonMissing
            ? messages.actions.reasonMissing
            : undefined
        }
        disabled={busy}
      />
      {error?.code === "SUGGESTION_CHANGED" ? (
        <Message title={messages.actions.failed} message={error.message} />
      ) : (
        error && <ActionFailed error={error} onReload={onReload} />
      )}
      {issue.job?.suggestedDeadline && (
        <>
          <Message
            kind="info"
            title={messages.assign.newDefault(
              formatDay(issue.job.suggestedDeadline),
            )}
            message={prioritise.deadlineKept(formatDay(issue.job.deadline))}
          />
          <Link href={`/assign/${issue.id}`} className={styles.strong}>
            {prioritise.changeDeadline}
          </Link>
        </>
      )}
      {isSaved && (
        <Message kind="info" icon="checkCircle" title={prioritise.saved} />
      )}
    </SidePanel>
  );
}
