import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import type { DisputeDetails } from "@/lib/disputes";
import { formatAge, formatDateTime } from "@/lib/format";
import { messages } from "@/messages";
import type { ActionProps } from "../../ActionDialog";
import styles from "../../evidence/Evidence.module.css";
import { DisputeForm, type DisputeAction } from "./DisputeForm";

const { disputes } = messages;

export function DisputeDecision(actions: ActionProps<DisputeDetails>) {
  const [open, setOpen] = useState<DisputeAction>();
  const { waiting } = actions.issue.dispute;
  if (!waiting) {
    return (
      <Message
        kind="info"
        icon="gavel"
        title={disputes.isDecided}
        message={disputes.isDecidedNote}
      />
    );
  }

  const { waitingFor, waitingSince } = waiting;
  const isVisitPending = waitingFor === "VISIT";
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle
          title={disputes.decide}
          note={`${disputes.waitingFor[waitingFor](formatDateTime(waitingSince))} · ${formatAge(waitingSince)}`}
        />
        {isVisitPending && (
          <Message
            kind="info"
            icon="pinDrop"
            title={disputes.visitPending}
            message={disputes.visitPendingNote}
          />
        )}
        <div className={styles.buttons}>
          <Button
            label={disputes.forms.reopen.submit}
            onClick={() => setOpen("reopen")}
          />
          {!isVisitPending && (
            <>
              <Button
                label={disputes.forms.reinspect.submit}
                kind="secondary"
                onClick={() => setOpen("reinspect")}
              />
              <Button
                label={disputes.forms.dismiss.submit}
                kind="danger"
                onClick={() => setOpen("dismiss")}
              />
            </>
          )}
        </div>
      </div>
      {open && (
        <DisputeForm
          {...actions}
          action={open}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Card>
  );
}
