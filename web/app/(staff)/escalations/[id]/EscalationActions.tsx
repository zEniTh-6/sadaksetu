import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import type { Escalation } from "@/lib/escalations";
import { messages } from "@/messages";
import type { ActionProps } from "../../ActionDialog";
import styles from "../../evidence/Evidence.module.css";
import { ExtendForm } from "./ExtendForm";
import { NoteForm } from "./NoteForm";
import { ReassignForm } from "./ReassignForm";

const { escalations } = messages;

type Action = "request" | "intervention" | "extend" | "reassign";

export function EscalationActions(actions: ActionProps<Escalation>) {
  const [open, setOpen] = useState<Action>();
  const { issue: job } = actions;
  if (!job.isOpen || !job.isOverdue) {
    return (
      <Message
        kind="info"
        icon="checkCircle"
        title={job.isOpen ? escalations.notOverdue : escalations.ended}
        message={escalations.noActions}
      />
    );
  }

  const { change } = job;
  const form = { ...actions, onClose: () => setOpen(undefined) };
  const button = (action: Action, kind?: "secondary") => (
    <Button
      label={escalations[action].submit}
      kind={kind}
      onClick={() => setOpen(action)}
    />
  );
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle
          title={escalations.actions}
          note={escalations.actionsNote}
        />
        {!job.officer.isActive && (
          <>
            <Message
              kind="info"
              icon="person"
              title={escalations.officerInactive}
              message={escalations.officerInactiveNote}
            />
            <Link href="/staff" className={styles.strong}>
              {escalations.openStaff}
            </Link>
          </>
        )}
        <div className={styles.buttons}>
          {job.officer.isActive && button("request")}
          {button("intervention", "secondary")}
          {change && !job.isPaused && button("extend", "secondary")}
          {change && button("reassign", "secondary")}
        </div>
      </div>
      {(open === "request" || open === "intervention") && (
        <NoteForm {...form} action={open} />
      )}
      {open === "extend" && change && <ExtendForm {...form} change={change} />}
      {open === "reassign" && change && (
        <ReassignForm {...form} change={change} />
      )}
    </Card>
  );
}
