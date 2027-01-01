import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import type { OpenSubmission, RepairDetails } from "@/lib/repairs";
import { messages } from "@/messages";
import type { ActionProps } from "../../ActionDialog";
import styles from "../../evidence/Evidence.module.css";
import { ApproveForm } from "./ApproveForm";
import { ReasonForm } from "./ReasonForm";

const { assign, evidence, repairs } = messages;

interface Props extends ActionProps<RepairDetails> {
  submission: OpenSubmission;
}

export function Decision({ submission, ...actions }: Props) {
  const [open, setOpen] = useState<"approve" | "reject" | "askVisit">();
  const { visitId, finding, isRevisitAsked, needsApprovalReason } =
    submission.decision;

  if (visitId === null || finding === null) {
    return (
      <Message
        kind="info"
        icon="pinDrop"
        title={repairs.notVisited}
        message={repairs.notVisitedNote}
      />
    );
  }
  if (isRevisitAsked) {
    return (
      <Message
        kind="info"
        icon="pinDrop"
        title={repairs.revisitAsked}
        message={repairs.revisitReason(
          actions.issue.waiting?.revisitReason ?? "",
        )}
      />
    );
  }

  const form = { ...actions, visitId, onClose: () => setOpen(undefined) };
  const isPartlyRepaired = finding === "PARTLY_REPAIRED";
  const rejectTexts = isPartlyRepaired ? repairs.sendBack : repairs.reject;
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={evidence.decision} note={repairs.paused} />
        {finding !== "REPAIRED" && (
          <Message
            kind="info"
            title={repairs.notRepaired}
            message={repairs.notRepairedNote[finding]}
          />
        )}
        <div className={styles.buttons}>
          {finding === "REPAIRED" && (
            <Button
              label={repairs.approve.submit}
              icon="check"
              onClick={() => setOpen("approve")}
            />
          )}
          <Button
            label={rejectTexts.submit}
            kind={isPartlyRepaired ? undefined : "danger"}
            onClick={() => setOpen("reject")}
          />
          <Button
            label={repairs.askVisit.submit}
            kind="secondary"
            onClick={() => setOpen("askVisit")}
          />
        </div>
      </div>
      {open === "approve" && (
        <ApproveForm {...form} needsReason={needsApprovalReason} />
      )}
      {open === "reject" && (
        <ReasonForm
          {...form}
          action="reject"
          texts={rejectTexts}
          hint={assign.contractorReads}
          danger={!isPartlyRepaired}
        />
      )}
      {open === "askVisit" && (
        <ReasonForm
          {...form}
          action="ask-visit"
          texts={repairs.askVisit}
          hint={repairs.askVisit.reasonHint}
        />
      )}
    </Card>
  );
}
