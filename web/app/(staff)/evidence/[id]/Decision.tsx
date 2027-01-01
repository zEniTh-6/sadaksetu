import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import type { RepairDetails, Submission } from "@/lib/repairs";
import { messages } from "@/messages";
import type { ActionProps } from "../../ActionDialog";
import styles from "../Evidence.module.css";
import { ApproveForm } from "./ApproveForm";
import { RejectRepairForm } from "./RejectRepairForm";

const { evidence } = messages;

interface Props extends ActionProps<RepairDetails> {
  submission: Submission;
}

export function Decision({ submission, ...actions }: Props) {
  const [open, setOpen] = useState<"approve" | "reject" | null>(null);

  if (!actions.issue.mayVerify) {
    return (
      <Message
        kind="info"
        icon="group"
        title={evidence.otherOfficer}
        message={evidence.otherOfficerNote}
      />
    );
  }
  if (submission.isHidden || !submission.decision.hasOwnVisit) {
    return (
      <Message
        kind="info"
        icon="pinDrop"
        title={evidence.visitFirst}
        message={evidence.visitFirstNote}
      />
    );
  }

  const { latestFinding, needsApprovalReason } = submission.decision;
  const isRepaired = latestFinding === "REPAIRED";
  const form = {
    ...actions,
    submissionId: submission.id,
    onClose: () => setOpen(null),
  };
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={evidence.decision} note={evidence.paused} />
        {!isRepaired && (
          <Message
            kind="info"
            title={evidence.notRepaired}
            message={evidence.notRepairedNote}
          />
        )}
        <div className={styles.buttons}>
          {isRepaired && (
            <Button
              label={evidence.approve.submit}
              icon="check"
              onClick={() => setOpen("approve")}
            />
          )}
          <Button
            label={evidence.reject.submit}
            kind="danger"
            onClick={() => setOpen("reject")}
          />
        </div>
      </div>
      {open === "approve" && (
        <ApproveForm {...form} needsReason={needsApprovalReason} />
      )}
      {open === "reject" && <RejectRepairForm {...form} />}
    </Card>
  );
}
